# Chinese mock papers: marks import status (issue #175)

Status of all 50 Chinese papers in `src/data/papers/manifest.json` for the Chinese mock exam (`chineseMockStatus()` in `src/lib/zhMock.js`, flag `NEXT_PUBLIC_CHINESE_MOCK_ENABLED`, default off). Marks live in `src/data/papers/zh_marks.json`; a paper is launchable only if it has an entry there and the plan builds. Marks are never invented. `inferred_equal_split` = printed section total divided equally over the section's items.

Out of scope here: engine support for `KanTu` / `ZuJu` / numeric word-bank answers, and fixing missing `meta.id`.

Counts: Launchable 4, Honest marks, needs owner decision 3, Plan cannot sit it 10, No sourced marks 33

| Paper id | Status | Reason |
|---|---|---|
| `p3_zh_wa1_2025` | Launchable | Imported (#175). CHIJ St Nicholas. 第一部分 14 + 第二部分 16 = 30; 阅读理解 marks printed per question (2, 2, 1, 3, 2); other sections `inferred_equal_split`. Printed answer key. Short mock (30 marks). |
| `p3_zh_wa1_tao_nan_2025` | Launchable | Marks in `zh_marks.json`: printed total /45; section totals in the header; 理解问答 marks printed per question (1, 1, 1, 2, 2, 2). Printed answer key. Catalogue label unchanged. |
| `p3_zh_wa1_tao_nan_maintest_2025` | Launchable | Imported (#175). Header 辨字 5 + 汉语拼音 2 + 词语选择 4 + 词语搭配 5 + 改写/扩写句子 8 + 短文填空 4 + 阅读理解(选择) 8 + 理解问答 9 = 45; 理解问答 marks printed per question; other sections `inferred_equal_split`. Printed answer key. |
| `p3_zh_wa1_tao_nan_supplementary5_2025` | Launchable | Imported (#175). Header `/45`, same section scheme; 理解问答 marks printed per question (1, 1, 1, 2, 2, 2). Printed answer key. Its own printed type is Supplementary Worksheet 5 (补充作业（五）), not WA1; the catalogue label says so. Possible overlap with `wa3_taonan_supp5_2025` (about 62% of items by a rough text compare; the manifest's stem check says 82%) and `supp5_tao_nan_hcl_2023` (71% of stems): do not sit both as separate practice. |
| `p3_zh_wa1_red_swastika_2025` | Honest marks, needs owner decision | Marks are honest (25) but the source has no printed answer key; the answers are derived. Not launched until the owner decides. |
| `p3_zh_wa1_redswastika_minirevision1_2025` | Honest marks, needs owner decision | Marks are honest (30) but the source has no printed answer key; the answers are derived. Not launched until the owner decides. |
| `wa3_peichun_term2_2025` | Honest marks, needs owner decision | Manifest has no total (`marks: null`) and `answerKeyNote: unknown`. Marks agree with the source but the total is not confirmed. Not launched until the owner decides. |
| `eoy_BodhiSchool_Paper2_2025` | Plan cannot sit it | Unsupported item kinds (`KanTu` / `ZuJu`), grid-style items, or a `mixed_printed_and_inferred` basis that `MARK_BASES` does not allow. |
| `eoy_nanhua_hcl_paper2_2025` | Plan cannot sit it | The pool entry has no `meta.id`, plus items with no `topic` and a `ZuJu` set. |
| `eoy_puti_2024_paper2` | Plan cannot sit it | Unsupported item kinds (`KanTu` / `ZuJu`), grid-style items, or a `mixed_printed_and_inferred` basis that `MARK_BASES` does not allow. |
| `eoy_redswastika_hcl_revision4_2025` | Plan cannot sit it | The pool entry has no `meta.id`, plus items with no `topic`, a `ZuJu` set and `KanTu` items. |
| `eoy_taonan_2023_paper2` | Plan cannot sit it | Marks agree, but TianKong/PeiDui answers are numeric indexes, so the plan reports "answer is not in the word bank". |
| `p3_zh_wa1_chij_revision1_2025` | Plan cannot sit it | Unsupported item kinds (`KanTu` / `ZuJu`), grid-style items, or a `mixed_printed_and_inferred` basis that `MARK_BASES` does not allow. |
| `wa3_peichun_term3_2025` | Plan cannot sit it | Unsupported item kinds (`KanTu` / `ZuJu`), grid-style items, or a `mixed_printed_and_inferred` basis that `MARK_BASES` does not allow. |
| `wa3_taonan_supp3_2024` | Plan cannot sit it | Marks agree, but TianKong/PeiDui answers are numeric indexes, so the plan reports "answer is not in the word bank". Overlaps `wa3_taonan_wa3_2025` by about 74%. |
| `wa3_taonan_supp5_2025` | Plan cannot sit it | Marks agree, but TianKong/PeiDui answers are numeric indexes, so the plan reports "answer is not in the word bank". Overlaps `p3_zh_wa1_tao_nan_supplementary5_2025` (about 62%). |
| `wa3_taonan_wa3_2025` | Plan cannot sit it | Marks agree, but TianKong/PeiDui answers are numeric indexes, so the plan reports "answer is not in the word bank". Overlaps `wa3_taonan_supp3_2024` by about 74%. |
| `eoy_aitong_higher_paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_CatholicHigh_Paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_gongjiao_2024_paper2` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_mahabodhi_higher_paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_nanhua_2021_paper1` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_nanhua_higher_paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_NanHua_Paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_nanyang_higher_paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_peihwa_2024_paper2` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_peiqun_2021_paper2` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_stnicholas_higher_paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_taonan_2024_paper2` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `eoy_taonan_higher_paper2_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `rev2_red_swastika_hcl_2024` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `rev2_st_nicholas_hcl_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `supp_tao_nan_hcl_2_2023` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `supp2_tao_nan_hcl_2024` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `supp5_tao_nan_hcl_2023` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_catholic_high_hcl` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_maha_bodhi_hcl_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_nan_hua_hcl_2023` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_nan_hua_hcl_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_nanyang_hcl_2024` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_nanyang_hcl_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_nanyang_hcl` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_pei_chun_public_hcl_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_pei_hwa_presbyterian_hcl` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa2_st_nicholas_hcl` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa3_catholic_high_hcl` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa3_pei_chun_public_hcl_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa3_chijstnicholas_rev3_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa3_chijstnicholas_rev4_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
| `wa3_redswastika_rev3_2025` | No sourced marks | No usable printed per-question marks or section scheme in the source. |
