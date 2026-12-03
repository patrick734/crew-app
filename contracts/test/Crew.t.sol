// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {CrewFeeVault} from "../src/CrewFeeVault.sol";
import {Crew} from "../src/Crew.sol";

contract Coin is ERC20 {
    address public creator;

    constructor(address creator_) ERC20("Coin", "COIN") {
        creator = creator_;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract CrewTest is Test {
    uint160 constant SQRT_PRICE_1_1 = 79228162514264337593543950336;

    PoolManager manager;
    PoolModifyLiquidityTest lp;
    PoolSwapTest swapper;
    CrewFeeVault vault;
    Crew crew;
    Coin coin;
    PoolKey key;
    address dev = makeAddr("dev");
    address org = makeAddr("org");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    function setUp() public {
        vm.warp(1_800_000_000);
        manager = new PoolManager(address(this));
        lp = new PoolModifyLiquidityTest(manager);
        swapper = new PoolSwapTest(manager);
        vault = new CrewFeeVault(address(this), makeAddr("treasury"));
        crew = new Crew(address(this), manager, payable(address(vault)), IHooks(address(0)), 3000, 60, 100, 5000);
        coin = new Coin(dev);
        key = crew.keyFor(address(coin));
        manager.initialize(key, SQRT_PRICE_1_1);
        coin.mint(address(this), 1e30);
        coin.approve(address(lp), type(uint256).max);
        coin.approve(address(swapper), type(uint256).max);
        vm.deal(address(this), 1e24);
        lp.modifyLiquidity{value: 1e21}(
            key, ModifyLiquidityParams({tickLower: -887_220, tickUpper: 887_220, liquidityDelta: SafeCast.toInt256(1e21), salt: 0}), ""
        );
        vm.deal(org, 100 ether);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(carol, 100 ether);
    }

    receive() external payable {}

    function _create(uint256 goal, uint256 minGoal, uint256 cap, uint256 minRate) internal returns (uint256 id) {
        vm.prank(org);
        id = crew.create{value: 1 ether}(address(coin), goal, minGoal, 1 days, cap, minRate, "raid");
    }

    function _join(address w, uint256 id, uint256 v) internal {
        vm.prank(w);
        crew.join{value: v}(id);
    }

    function test_goalReached_buy_andProRataShares() public {
        uint256 id = _create(10 ether, 5 ether, 0, 0);
        _join(alice, id, 3 ether);
        _join(bob, id, 6 ether);
        assertEq(crew.getCrew(id).raised, 10 ether);
        assertEq(crew.getCrew(id).members, 3);
        vm.expectRevert(abi.encodeWithSelector(Crew.OverGoal.selector, 0));
        _join(carol, id, 1 ether);
        // Anyone triggers the buy once the goal is reached.
        vm.prank(carol);
        uint256 tokens = crew.buy(id);
        Crew.Info memory c = crew.getCrew(id);
        assertEq(uint8(c.state), uint8(Crew.State.Bought));
        assertEq(c.spent, 9.9 ether); // 1% fee
        assertEq(crew.owed(dev), 0.05 ether);
        assertEq(address(vault).balance, 0.05 ether);
        // Shares: org 1/10, alice 3/10, bob 6/10. Anyone can settle for anyone.
        crew.settle(id, alice);
        crew.settle(id, bob);
        vm.prank(alice);
        crew.settle(id, org);
        assertEq(coin.balanceOf(alice), (tokens * 3) / 10);
        assertEq(coin.balanceOf(bob), (tokens * 6) / 10);
        assertEq(coin.balanceOf(org), tokens / 10);
        assertLe(coin.balanceOf(address(crew)), 2);
        vm.expectRevert(Crew.NothingToClaim.selector);
        crew.settle(id, alice);
        vm.expectRevert(Crew.NothingToClaim.selector);
        crew.settle(id, carol);
    }

    function test_deadline_buysWhatWasRaised_ifAtLeastTheMinimum() public {
        uint256 id = _create(10 ether, 3 ether, 0, 0);
        _join(alice, id, 2 ether);
        vm.expectRevert(Crew.NotReady.selector);
        crew.buy(id);
        vm.warp(block.timestamp + 1 days);
        crew.buy(id);
        assertEq(crew.getCrew(id).spent, 2.97 ether);
    }

    function test_tooLittle_refunds_andLeave() public {
        uint256 id = _create(10 ether, 5 ether, 0, 0);
        _join(alice, id, 2 ether);
        _join(bob, id, 1 ether);
        // Bob changes his mind before the deadline.
        vm.prank(bob);
        crew.leave(id, 1 ether);
        assertEq(bob.balance, 100 ether);
        assertEq(crew.getCrew(id).members, 2);
        vm.warp(block.timestamp + 1 days);
        vm.expectRevert(Crew.NotReady.selector);
        crew.buy(id);
        assertTrue(crew.failed(id));
        crew.settle(id, alice);
        assertEq(alice.balance, 100 ether);
        assertEq(uint8(crew.getCrew(id).state), uint8(Crew.State.Refunding));
        vm.prank(alice);
        vm.expectRevert(Crew.NotCollecting.selector);
        crew.leave(id, 1);
    }

    function test_notBoughtInTime_refunds() public {
        uint256 id = _create(2 ether, 1 ether, 0, 0);
        _join(alice, id, 1 ether);
        vm.warp(block.timestamp + 1 days + 2 days + 1);
        vm.expectRevert(Crew.NotReady.selector);
        crew.buy(id);
        crew.settle(id, org);
        crew.settle(id, alice);
        assertEq(org.balance, 100 ether);
        assertEq(alice.balance, 100 ether);
    }

    function test_cancel_capAndPriceCap() public {
        // Price cap: at least 95% of the tokens 1 HYPE buys right now.
        (bool ok, bytes memory err) = address(crew).call(abi.encodeCall(crew.quote, (address(coin), 1 ether)));
        assertFalse(ok);
        uint256 q;
        assembly {
            q := mload(add(err, 36))
        }
        uint256 id = _create(3 ether, 3 ether, 1 ether, (q * 95) / 100);
        vm.expectRevert(abi.encodeWithSelector(Crew.OverCap.selector, 1 ether));
        _join(alice, id, 1.5 ether);
        _join(alice, id, 1 ether);
        _join(bob, id, 1 ether);
        // Someone pumps the coin before the buy: the price cap stops it.
        swapper.swap{value: 300 ether}(
            key,
            SwapParams({zeroForOne: true, amountSpecified: -300 ether, sqrtPriceLimitX96: TickMath.MIN_SQRT_PRICE + 1}),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ""
        );
        vm.expectRevert();
        crew.buy(id);
        // Only the organizer can call it off; then everyone is refunded.
        vm.prank(alice);
        vm.expectRevert(Crew.NotOrganizer.selector);
        crew.cancel(id);
        vm.prank(org);
        crew.cancel(id);
        crew.settle(id, bob);
        assertEq(bob.balance, 100 ether);
        vm.expectRevert(Crew.NotCollecting.selector);
        _join(carol, id, 1 ether);
    }

    function test_validation_andClaim() public {
        vm.startPrank(org);
        vm.expectRevert(Crew.BadCrew.selector);
        crew.create(address(coin), 0, 0, 1 days, 0, 0, "");
        vm.expectRevert(Crew.BadCrew.selector);
        crew.create(address(coin), 1 ether, 2 ether, 1 days, 0, 0, "");
        vm.expectRevert(Crew.BadCrew.selector);
        crew.create(address(coin), 1 ether, 1 ether, 1 minutes, 0, 0, "");
        vm.expectRevert(Crew.BadCrew.selector);
        crew.create(makeAddr("eoa"), 1 ether, 1 ether, 1 days, 0, 0, "");
        vm.stopPrank();
        uint256 id = _create(1 ether, 1 ether, 0, 0);
        crew.buy(id);
        vm.prank(alice);
        crew.claim(dev);
        assertEq(dev.balance, 0.005 ether);
        vm.expectRevert(Crew.NothingOwed.selector);
        crew.claim(dev);
        vm.expectRevert(Crew.InvalidConfig.selector);
        crew.setSettings(201, 0);
        assertEq(crew.crewsJoined(org)[0], id);
        assertEq(crew.membersOf(id)[0], org);
        assertEq(crew.crewsForCoin(address(coin)).length, 1);
    }

    /// Whatever members put in, the shares add up to what was bought and HYPE is all accounted for.
    function testFuzz_sharesAddUp(uint64 a, uint64 b, uint64 c) public {
        uint256 x = bound(a, 0.001 ether, 30 ether);
        uint256 y = bound(b, 0.001 ether, 30 ether);
        uint256 z = bound(c, 0.001 ether, 30 ether);
        vm.prank(org);
        uint256 id = crew.create{value: x}(address(coin), x + y + z, 1, 1 days, 0, 0, "");
        _join(alice, id, y);
        _join(bob, id, z);
        uint256 tokens = crew.buy(id);
        crew.settle(id, org);
        crew.settle(id, alice);
        crew.settle(id, bob);
        assertEq(coin.balanceOf(org) + coin.balanceOf(alice) + coin.balanceOf(bob) + coin.balanceOf(address(crew)), tokens);
        assertLe(coin.balanceOf(address(crew)), 3);
        assertEq(address(crew).balance, crew.owed(dev));
    }
}
