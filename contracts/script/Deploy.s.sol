// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {CrewFeeVault} from "../src/CrewFeeVault.sol";
import {Crew} from "../src/Crew.sol";

/**
 * Deploys Crew on Elysium mainnet: the fee vault and the group buys, set up for Montra's pools. The fee on each
 * group buy defaults to 1%, half of it to the coin's creator.
 *
 *   forge script script/Deploy.s.sol --rpc-url <elysium rpc> --broadcast --account <keystore>
 */
contract Deploy is Script {
    function run() external returns (CrewFeeVault vault, Crew crew) {
        if (block.chainid != 99901 && !vm.envOr("ALLOW_OTHER_CHAIN", false)) {
            revert("Not Elysium mainnet (chain 99901)");
        }
        vm.startBroadcast();
        address owner = vm.envOr("OWNER", msg.sender);
        address treasury = vm.envOr("TREASURY", owner);
        vault = new CrewFeeVault(owner, treasury);
        crew = new Crew(
            owner,
            IPoolManager(vm.envOr("POOL_MANAGER", address(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1))),
            payable(address(vault)),
            IHooks(vm.envOr("MONTRA_HOOK", address(0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC))),
            uint24(vm.envOr("POOL_FEE", uint256(8388608))),
            int24(vm.envOr("TICK_SPACING", int256(200))),
            uint16(vm.envOr("FEE_BPS", uint256(100))),
            uint16(vm.envOr("CREATOR_SHARE_BPS", uint256(5000)))
        );
        vm.stopBroadcast();
        console2.log("CrewFeeVault:", address(vault));
        console2.log("Crew:        ", address(crew));
        console2.log("Owner:", owner, "Treasury:", treasury);
        console2.log("Deployed at block (approx):", block.number);
    }
}
