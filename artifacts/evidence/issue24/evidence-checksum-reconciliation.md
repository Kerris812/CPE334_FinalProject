# Issue #24 evidence checksum reconciliation

The cleanup removes only extra newline bytes at the end of 16 logs committed in `f4060ca`. All test output lines and results are unchanged, including the final 468 passing tests with zero failures and zero skips. The original logs remain available in that commit.

All five candidate manifests retain their original bytes and candidate identities. For the final release manifest, the only differences are the cleaned logs identified below. Every other listed input, including application code, tests and migrations, still matches.

| Candidate manifest | Original and current SHA-256 | Cleaned logs listed |
| --- | --- | ---: |
| [candidate-manifest.sha256](candidate-manifest.sha256) | `720e47c17cd14ad62486d567ff5fde85b5f45061282b1824bbadd36d18e7439a` | 0 |
| [final-release/candidate-manifest.sha256](final-release/candidate-manifest.sha256) | `4dfaf2bf9f14b7941bf42d0e2e27e2a10f115718d9f10b8ef48c622667993bab` | 16 |
| [home-navigation/candidate-manifest.sha256](home-navigation/candidate-manifest.sha256) | `65a89c39c0ac16a667f0b2f5254ab28db41a22a15bb0057b6032b7c05e76a013` | 15 |
| [ui-polish/candidate-manifest.sha256](ui-polish/candidate-manifest.sha256) | `5c658226c26c75983f4ec971ec519a4a9e8df36e4b3f9cabf98c5da376a4cc9d` | 14 |
| [ui-refinement/candidate-manifest.sha256](ui-refinement/candidate-manifest.sha256) | `82785b422ee6c6638172cc55d9958953bda96dbf7082bee81c3ce8f867979fa0` | 0 |

| Evidence log | Original SHA-256 | Cleaned SHA-256 |
| --- | --- | --- |
| [focused/api-focused-final.txt](focused/api-focused-final.txt) | `1bed236910d753ecb31b0cdc8b50373c323cf718f4d599b930ce670209d37858` | `c46be0211b2dfe8fd0d25de0e668fcfa52e23c34dcf255565bb9bc733bc290ad` |
| [focused/ui-focused-final.txt](focused/ui-focused-final.txt) | `82a5f4cb789dbefa73277faf693af2c61c14128b36556b671bc51e660096049c` | `98c30c887de86426fd265e9fcab64c8124fb9ee46b5704695250117e921c87c6` |
| [home-navigation/regression/client-ui.txt](home-navigation/regression/client-ui.txt) | `a9f1705cb9d9a21ff349a48da02c77b664efc30fca064d28af27127425b9cbf6` | `b206f68e940718a42ff7eb81c84f0cdccc679d82da5eff88c5e60a795778190e` |
| [regression/client-ui.txt](regression/client-ui.txt) | `20a01fbc477a8c63f8a99b09db365326f41b422a3b26890eed20e24a46be38c3` | `924430b1762dbd1b7e0f82d507820f1d24dab287fc4a44641e623c84dd49d9b1` |
| [regression/server-api.txt](regression/server-api.txt) | `c0742f7f6cd5db85166ccc43d82649e88a37596c895dc48e4e201a15bdc99782` | `6d2c6ae848b2e79ed28c75992e7ce2fcb9f0bc5fbb27871c76b6ef1af2ffc601` |
| [regression/server-build.txt](regression/server-build.txt) | `c252d505c53c882dfd6618734f5ac80af898a5e99be33f639d990dde63641362` | `528ce20077b6e0d7942b6f2369e7b9c532036602e40661154f4e74c17d851998` |
| [regression/server-database.txt](regression/server-database.txt) | `b92bf0d11b18142d3b7d597055cdc2a3695b717f7e7d463de88fc29972797b39` | `782ef1b58cacba8af05eb7f7cc9015d2b4bbe93ba5695fd0c52f40b5d0bc1790` |
| [regression/server-typecheck.txt](regression/server-typecheck.txt) | `c242951157640381246b8ec8881a7dd99ed580f1dd0b05044a0eb9d20ee715c8` | `e8e4c3697d75790746b6f45f78e3055ceef2c818cc3c1f045651995cfaf2f8e5` |
| [regression/server-unit.txt](regression/server-unit.txt) | `7854c8357ee2b33b88585fd81398c0b1c187508cd93403022fa68229b9cec53c` | `826bc89e07f4512d2924ac3b69ad1559ad4b9c4113cbeff0c9be32f12e7303ce` |
| [ui-polish/regression/client-ui.txt](ui-polish/regression/client-ui.txt) | `6a3976e0263ad30fb66f3d3ec2527aed111debbb9b73f5ca3324bf64d2cf131f` | `ae87fcc37b5029281c1f98980b425b7ad43bbf460264c70ac336dcdec0e4e61b` |
| [ui-refinement/regression/client-ui.txt](ui-refinement/regression/client-ui.txt) | `c088453878b7dae16aa070ab931de777df068741d95d336008f0973353e61388` | `da3c4385d22799fd4205d445b0a1c9670361a17ada45a981a49ba531fb2a1856` |
| [ui-refinement/regression/server-api.txt](ui-refinement/regression/server-api.txt) | `a70c9573adb42921e12dbd04b2cfe5cc800b21cd4b355e2082d6968432eb07d0` | `5239eeda37d8f269f20c6fd6e7d2012d4590fb7020a49b6848bc5ebb757de243` |
| [ui-refinement/regression/server-build.txt](ui-refinement/regression/server-build.txt) | `c252d505c53c882dfd6618734f5ac80af898a5e99be33f639d990dde63641362` | `528ce20077b6e0d7942b6f2369e7b9c532036602e40661154f4e74c17d851998` |
| [ui-refinement/regression/server-database.txt](ui-refinement/regression/server-database.txt) | `52cd7c23c63585ad4f617667390b62458e50a2e45bc78bc375261dc579e2cb10` | `234049aa002ed35962f9eb2ae934c00b8fec1269b52548d474f642503100088b` |
| [ui-refinement/regression/server-typecheck.txt](ui-refinement/regression/server-typecheck.txt) | `c242951157640381246b8ec8881a7dd99ed580f1dd0b05044a0eb9d20ee715c8` | `e8e4c3697d75790746b6f45f78e3055ceef2c818cc3c1f045651995cfaf2f8e5` |
| [ui-refinement/regression/server-unit.txt](ui-refinement/regression/server-unit.txt) | `01322a4732537f6da3e63b4bdf78eb49b95c989740da54479cc00091d7f4b6e8` | `21bfd2086de662d989faafb5d05afc6f3c7a8144abb0627f3096662d6f9bee58` |
