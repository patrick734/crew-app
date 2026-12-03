// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {CrewFeeVault} from "../src/CrewFeeVault.sol";
import {Crew} from "../src/Crew.sol";

/// A group buy of a live Montra coin on a fork of Elysium. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract CrewFork -vv
contract CrewForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    address constant ROOM_CREATOR = 0xB08Abe37b9Dd68cc6916061f05b8e75C4c5B5f31;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_roomGroupBuy() public {
        CrewFeeVault vault = new CrewFeeVault(address(this), address(this));
        Crew crew = new Crew(
            address(this),
            IPoolManager(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1),
            payable(address(vault)),
            IHooks(0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC),
            8388608,
            200,
            100,
            5000
        );
        address a = makeAddr("a");
        address b = makeAddr("b");
        vm.deal(a, 5 ether);
        vm.deal(b, 5 ether);
        vm.prank(a);
        uint256 id = crew.create{value: 1 ether}(ROOM, 3 ether, 1 ether, 1 hours, 0, 0, "room raid");
        vm.prank(b);
        crew.join{value: 2 ether}(id);
        uint256 tokens = crew.buy(id);
        emit log_named_decimal_uint("ROOM bought by the crew for 3 HYPE", tokens, 18);
        crew.settle(id, a);
        crew.settle(id, b);
        assertEq(IERC20(ROOM).balanceOf(a), tokens / 3);
        assertEq(IERC20(ROOM).balanceOf(b), (tokens * 2) / 3);
        assertEq(crew.owed(ROOM_CREATOR), 0.015 ether);
    }
}
