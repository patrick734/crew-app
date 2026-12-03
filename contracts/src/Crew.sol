// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

/// @notice Montra coins expose the wallet that launched them.
interface ICreatorToken {
    function creator() external view returns (address);
}

/**
 * @title Crew
 * @notice Group buys of any coin launched on Montra. A crew pools HYPE toward a goal; then one buy goes through the
 *         coin's Uniswap v4 pool and every member claims tokens in proportion to what they put in.
 *
 *          - The organizer sets the goal, a minimum that's enough to buy anyway at the deadline, the deadline, an
 *            optional cap per wallet, and a price cap (`minRate`: the least tokens per 1 HYPE the buy may get).
 *          - Members join (and may leave) while it's collecting. Anyone can trigger the buy once the goal is reached,
 *            or after the deadline if at least the minimum was raised; the price cap is enforced on the swap itself.
 *          - If the minimum isn't raised by the deadline, the organizer cancels, or nobody buys within BUY_WINDOW after
 *            the deadline, everyone takes their HYPE back.
 *
 *         A fee (`feeBps`, at most `MAX_FEE_BPS`) is taken from the HYPE that's spent; `creatorShareBps` of it is
 *         credited to the coin's creator (claimable), the rest goes to the fee vault. The owner can change only the
 *         fee and that split. Nothing else can move members' HYPE or tokens.
 */
contract Crew is IUnlockCallback, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint256 public constant MIN_DURATION = 10 minutes;
    uint256 public constant MAX_DURATION = 30 days;
    uint256 public constant BUY_WINDOW = 2 days;
    uint256 public constant MAX_NAME = 48;

    enum State {
        None,
        Collecting,
        Bought,
        Refunding
    }

    struct Info {
        address coin;
        address organizer;
        State state;
        uint32 members;
        uint40 createdAt;
        uint40 deadline;
        uint40 boughtAt;
        uint256 goal;
        uint256 minGoal;
        uint256 maxPerWallet; // 0 = no cap
        uint256 minRate; // least tokens per 1e18 HYPE swapped (after the fee); 0 = no price cap
        uint256 raised;
        uint256 tokens; // bought, to be shared
        uint256 spent; // HYPE swapped (after the fee)
        string name;
    }

    IPoolManager public immutable poolManager;
    address payable public immutable feeVault;
    IHooks public immutable hooks;
    uint24 public immutable poolFee;
    int24 public immutable tickSpacing;

    uint16 public feeBps;
    uint16 public creatorShareBps;

    Info[] private _crews;
    mapping(uint256 id => mapping(address => uint256)) public depositOf;
    mapping(uint256 id => mapping(address => bool)) public settled;
    mapping(uint256 id => address[]) private _members;
    mapping(address coin => uint256[]) private _byCoin;
    mapping(address wallet => uint256[]) private _joined;
    mapping(uint256 id => mapping(address => bool)) private _listed;
    mapping(address wallet => uint256) public owed;
    mapping(address wallet => uint256) public earned;

    event CrewCreated(uint256 indexed id, address indexed coin, address indexed organizer, uint256 goal, uint256 minGoal, uint40 deadline, uint256 minRate, string name);
    event Joined(uint256 indexed id, address indexed wallet, uint256 amount, uint256 raised);
    event Left(uint256 indexed id, address indexed wallet, uint256 amount, uint256 raised);
    event Bought(uint256 indexed id, address indexed caller, uint256 spent, uint256 tokens, uint256 fee, uint256 creatorCut);
    event Cancelled(uint256 indexed id);
    event TokensClaimed(uint256 indexed id, address indexed wallet, uint256 tokens);
    event Refunded(uint256 indexed id, address indexed wallet, uint256 amount);
    event Claimed(address indexed wallet, uint256 amount);
    event SettingsSet(uint16 feeBps, uint16 creatorShareBps);

    error InvalidConfig();
    error BadCrew();
    error NotCollecting();
    error PastDeadline();
    error OverGoal(uint256 room);
    error OverCap(uint256 room);
    error NotMember();
    error NotReady();
    error NotOrganizer();
    error TooExpensive(uint256 out, uint256 minOut);
    error PartialFill();
    error NothingToClaim();
    error Overpaid(uint256 paid, uint256 budget);
    error QuoteResult(uint256 out);
    error NotPoolManager();
    error NothingOwed();
    error TransferFailed();

    struct Job {
        address coin;
        uint256 amountIn;
        bool quoting;
    }

    constructor(
        address owner_,
        IPoolManager poolManager_,
        address payable feeVault_,
        IHooks hooks_,
        uint24 poolFee_,
        int24 tickSpacing_,
        uint16 feeBps_,
        uint16 creatorShareBps_
    ) Ownable(owner_) {
        if (address(poolManager_) == address(0) || feeVault_ == address(0) || tickSpacing_ <= 0) revert InvalidConfig();
        poolManager = poolManager_;
        feeVault = feeVault_;
        hooks = hooks_;
        poolFee = poolFee_;
        tickSpacing = tickSpacing_;
        _set(feeBps_, creatorShareBps_);
    }

    receive() external payable {
        if (msg.sender != address(poolManager)) revert TransferFailed();
    }

    // ------------------------------------------------------------------ crews

    /// @notice Starts a crew. Send HYPE to join it straight away (optional).
    function create(
        address coin,
        uint256 goal,
        uint256 minGoal,
        uint256 duration,
        uint256 maxPerWallet,
        uint256 minRate,
        string calldata name
    ) external payable nonReentrant returns (uint256 id) {
        if (coin.code.length == 0 || goal == 0 || minGoal == 0 || minGoal > goal || bytes(name).length > MAX_NAME) revert BadCrew();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert BadCrew();
        if (maxPerWallet != 0 && maxPerWallet < minGoal / 100) revert BadCrew();
        id = _crews.length;
        _crews.push(
            Info({
                coin: coin,
                organizer: msg.sender,
                state: State.Collecting,
                members: 0,
                createdAt: uint40(block.timestamp),
                deadline: uint40(block.timestamp + duration),
                boughtAt: 0,
                goal: goal,
                minGoal: minGoal,
                maxPerWallet: maxPerWallet,
                minRate: minRate,
                raised: 0,
                tokens: 0,
                spent: 0,
                name: name
            })
        );
        _byCoin[coin].push(id);
        emit CrewCreated(id, coin, msg.sender, goal, minGoal, uint40(block.timestamp + duration), minRate, name);
        if (msg.value != 0) _join(id, msg.value);
    }

    /// @notice Puts the HYPE sent into crew `id` (up to its goal and the per-wallet cap).
    function join(uint256 id) external payable nonReentrant {
        if (msg.value == 0) revert BadCrew();
        _join(id, msg.value);
    }

    /// @notice Takes `amount` of your HYPE back out while the crew is still collecting.
    function leave(uint256 id, uint256 amount) external nonReentrant {
        Info storage c = _crews[id];
        if (c.state != State.Collecting) revert NotCollecting();
        if (block.timestamp >= c.deadline) revert PastDeadline();
        uint256 d = depositOf[id][msg.sender];
        if (amount == 0 || amount > d) revert NotMember();
        depositOf[id][msg.sender] = d - amount;
        c.raised -= amount;
        if (d == amount) c.members -= 1;
        emit Left(id, msg.sender, amount, c.raised);
        _send(msg.sender, amount);
    }

    /// @notice Buys the coin with everything raised. Anyone may call it once the goal is reached, or after the
    ///         deadline (until BUY_WINDOW later) if at least the minimum was raised.
    function buy(uint256 id) external nonReentrant returns (uint256 tokens) {
        Info storage c = _crews[id];
        if (c.state != State.Collecting) revert NotCollecting();
        bool full = c.raised >= c.goal;
        bool due = block.timestamp >= c.deadline && c.raised >= c.minGoal;
        if (!(full || due) || block.timestamp > uint256(c.deadline) + BUY_WINDOW) revert NotReady();
        uint256 fee = (c.raised * feeBps) / BPS;
        uint256 amountIn = c.raised - fee;
        IERC20 coin = IERC20(c.coin);
        uint256 before = coin.balanceOf(address(this));
        (uint256 paid,) = _swap(Job({coin: c.coin, amountIn: amountIn, quoting: false}));
        if (paid != amountIn) revert PartialFill();
        tokens = coin.balanceOf(address(this)) - before;
        uint256 minOut = (amountIn * c.minRate) / 1e18;
        if (tokens < minOut || tokens == 0) revert TooExpensive(tokens, minOut);
        c.state = State.Bought;
        c.tokens = tokens;
        c.spent = amountIn;
        c.boughtAt = uint40(block.timestamp);
        uint256 cut = _takeFee(c.coin, fee);
        emit Bought(id, msg.sender, amountIn, tokens, fee, cut);
    }

    /// @notice The organizer can call the crew off before the buy; everyone can then take their HYPE back.
    function cancel(uint256 id) external {
        Info storage c = _crews[id];
        if (msg.sender != c.organizer) revert NotOrganizer();
        if (c.state != State.Collecting) revert NotCollecting();
        c.state = State.Refunding;
        emit Cancelled(id);
    }

    /// @notice After the buy: sends `wallet` its share of the tokens. Otherwise, once the crew can no longer buy
    ///         (too little raised by the deadline, cancelled, or not bought in time): refunds its HYPE. Anyone may call
    ///         it; it always pays that wallet.
    function settle(uint256 id, address wallet) external nonReentrant returns (uint256 amount) {
        Info storage c = _crews[id];
        uint256 d = depositOf[id][wallet];
        if (d == 0 || settled[id][wallet]) revert NothingToClaim();
        if (c.state == State.Collecting && _failed(c)) {
            c.state = State.Refunding;
            emit Cancelled(id);
        }
        settled[id][wallet] = true;
        if (c.state == State.Bought) {
            amount = (c.tokens * d) / c.raised;
            IERC20(c.coin).safeTransfer(wallet, amount);
            emit TokensClaimed(id, wallet, amount);
        } else if (c.state == State.Refunding) {
            amount = d;
            _send(wallet, amount);
            emit Refunded(id, wallet, amount);
        } else {
            revert NothingToClaim();
        }
    }

    /// @notice Tokens the pool gives right now for `amountIn` HYPE. Always reverts with QuoteResult(out).
    function quote(address coin, uint256 amountIn) external returns (uint256) {
        _swap(Job({coin: coin, amountIn: amountIn, quoting: true}));
        return 0; // unreachable
    }

    /// @notice Sends a coin creator their share of fees. Anyone may call it; it always pays that wallet.
    function claim(address wallet) external nonReentrant returns (uint256 amount) {
        amount = owed[wallet];
        if (amount == 0) revert NothingOwed();
        owed[wallet] = 0;
        _send(wallet, amount);
        emit Claimed(wallet, amount);
    }

    // ------------------------------------------------------------------ views

    function crewCount() external view returns (uint256) {
        return _crews.length;
    }

    function getCrew(uint256 id) external view returns (Info memory) {
        return _crews[id];
    }

    function getCrews(uint256[] calldata ids) external view returns (Info[] memory out) {
        out = new Info[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = _crews[ids[i]];
        }
    }

    function crewsForCoin(address coin) external view returns (uint256[] memory) {
        return _byCoin[coin];
    }

    function crewsJoined(address wallet) external view returns (uint256[] memory) {
        return _joined[wallet];
    }

    function membersOf(uint256 id) external view returns (address[] memory) {
        return _members[id];
    }

    /// @notice Whether crew `id` can no longer buy, so members get refunds.
    function failed(uint256 id) external view returns (bool) {
        Info storage c = _crews[id];
        return c.state == State.Refunding || (c.state == State.Collecting && _failed(c));
    }

    function keyFor(address coin) public view returns (PoolKey memory) {
        return PoolKey({currency0: Currency.wrap(address(0)), currency1: Currency.wrap(coin), fee: poolFee, tickSpacing: tickSpacing, hooks: hooks});
    }

    function setSettings(uint16 feeBps_, uint16 creatorShareBps_) external onlyOwner {
        _set(feeBps_, creatorShareBps_);
    }

    // --------------------------------------------------------------- internal

    function _join(uint256 id, uint256 amount) private {
        Info storage c = _crews[id];
        if (c.state != State.Collecting) revert NotCollecting();
        if (block.timestamp >= c.deadline) revert PastDeadline();
        if (c.raised + amount > c.goal) revert OverGoal(c.goal - c.raised);
        uint256 d = depositOf[id][msg.sender];
        if (c.maxPerWallet != 0 && d + amount > c.maxPerWallet) revert OverCap(c.maxPerWallet - d);
        if (d == 0) c.members += 1;
        if (!_listed[id][msg.sender]) {
            _listed[id][msg.sender] = true;
            _members[id].push(msg.sender);
            _joined[msg.sender].push(id);
        }
        depositOf[id][msg.sender] = d + amount;
        c.raised += amount;
        emit Joined(id, msg.sender, amount, c.raised);
    }

    function _failed(Info storage c) private view returns (bool) {
        if (block.timestamp < c.deadline) return false;
        // Past the deadline: failed if too little was raised, or if nobody bought within the window.
        return c.raised < c.minGoal || block.timestamp > uint256(c.deadline) + BUY_WINDOW;
    }

    function _set(uint16 feeBps_, uint16 creatorShareBps_) private {
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ > BPS) revert InvalidConfig();
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        emit SettingsSet(feeBps_, creatorShareBps_);
    }

    function _takeFee(address coin, uint256 fee) private returns (uint256 cut) {
        if (fee == 0) return 0;
        address creator = _creatorOf(coin);
        if (creator != address(0)) {
            cut = (fee * creatorShareBps) / BPS;
            owed[creator] += cut;
            earned[creator] += cut;
        }
        if (fee - cut != 0) _send(feeVault, fee - cut);
    }

    function _swap(Job memory job) private returns (uint256 paid, uint256 out) {
        return abi.decode(poolManager.unlock(abi.encode(job)), (uint256, uint256));
    }

    /// @inheritdoc IUnlockCallback
    /// @dev Always a buy (HYPE is currency0); tokens are taken to this contract for members to claim.
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        Job memory j = abi.decode(data, (Job));
        PoolKey memory key = keyFor(j.coin);
        BalanceDelta delta = poolManager.swap(
            key, SwapParams({zeroForOne: true, amountSpecified: -SafeCast.toInt256(j.amountIn), sqrtPriceLimitX96: TickMath.MIN_SQRT_PRICE + 1}), ""
        );
        int128 inDelta = delta.amount0();
        int128 outDelta = delta.amount1();
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 paid = inDelta < 0 ? uint256(uint128(-inDelta)) : 0;
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 out = outDelta > 0 ? uint256(uint128(outDelta)) : 0;
        if (paid > j.amountIn) revert Overpaid(paid, j.amountIn);
        if (j.quoting) revert QuoteResult(out);
        if (paid != 0) poolManager.settle{value: paid}();
        if (out != 0) poolManager.take(key.currency1, address(this), out);
        return abi.encode(paid, out);
    }

    function _creatorOf(address coin) private view returns (address) {
        try ICreatorToken(coin).creator() returns (address c) {
            return c;
        } catch {
            return address(0);
        }
    }

    function _send(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
