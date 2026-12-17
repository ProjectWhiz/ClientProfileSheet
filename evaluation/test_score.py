import unittest

from score import CONFIG, NAICS_INDUSTRIES, calculate_evaluation, score_customer_profile


class EvaluationScoreTests(unittest.TestCase):
    def test_tier_boundaries_and_separate_program_price(self):
        questions = len(CONFIG["assessmentQuestions"])
        cases = ((0, "Silver", 750), (7, "Silver", 750), (8, "Gold", 2500),
                 (14, "Gold", 2500), (15, "Platinum", 6500), (20, "Platinum", 6500))
        for target, tier, price in cases:
            with self.subTest(score=target):
                answers = [2] * (target // 2) + ([1] if target % 2 else [])
                answers += [0] * (questions - len(answers))
                result = calculate_evaluation(answers, {}, [])
                self.assertEqual(result["selfReportedScore"], target)
                self.assertEqual(result["preliminaryTier"], tier)
                self.assertEqual(result["tierProgramPrice"], price)

    def test_customer_score_rewards_information_not_business_readiness(self):
        empty = score_customer_profile({}, [])
        complete = score_customer_profile(
            {
                "companyName": "Example Co",
                "industry": "Retail",
                "contactName": "Alex",
                "email": "alex@example.com",
                "officePhone": "555-123-4567",
                "businessDescription": "A" * 120,
                "basicNeedsGoals": "A" * 30,
                "city": "Austin",
                "state": "TX",
                "zip": "78701",
                "website": "https://example.com",
                "organizationType": "Small Biz",
                "primaryNeed": "Grow online",
            },
            ["logo-design"],
        )
        self.assertEqual(empty["total"], 0)
        self.assertEqual(complete["total"], 10)
        self.assertEqual(complete["interpretation"], "Strong Profile Context")

    def test_exact_naics_code_and_normalized_title_earn_business_identity_bonus(self):
        for industry in ("111110", "  soybean FARMING  "):
            with self.subTest(industry=industry):
                result = score_customer_profile({"companyName": "Example Co", "industry": industry}, [])
                self.assertEqual(result["categories"]["businessIdentity"], 0.9)
                self.assertEqual(result["naicsIndustry"], {"code": "111110", "title": "Soybean Farming"})
                self.assertEqual(result["total"], 1.4)

    def test_partial_or_non_six_digit_industry_does_not_match(self):
        for industry in ("Farming", "11111", "1111100"):
            with self.subTest(industry=industry):
                result = score_customer_profile({"companyName": "Example Co", "industry": industry}, [])
                self.assertEqual(result["categories"]["businessIdentity"], 0.4)
                self.assertIsNone(result["naicsIndustry"])

    def test_naics_dataset_contains_the_2022_six_digit_us_industries(self):
        self.assertEqual(len(NAICS_INDUSTRIES), 1012)
        self.assertEqual(NAICS_INDUSTRIES["928120"], "International Affairs")

    def test_naics_bonus_does_not_raise_customer_score_above_ten(self):
        profile = {
            "companyName": "Example Co",
            "industry": "111110",
            "contactName": "Alex",
            "email": "alex@example.com",
            "officePhone": "555-123-4567",
            "businessDescription": "A" * 120,
            "basicNeedsGoals": "A" * 30,
            "city": "Austin",
            "state": "TX",
            "zip": "78701",
            "website": "https://example.com",
            "organizationType": "Small Biz",
            "primaryNeed": "Grow online",
        }
        result = score_customer_profile(profile, ["logo-design"])
        self.assertEqual(result["categories"]["businessIdentity"], 1.5)
        self.assertEqual(result["uncappedTotal"], 10.5)
        self.assertEqual(result["total"], 10)

    def test_requested_and_recommended_addons_are_separate_and_priced_from_catalog(self):
        result = calculate_evaluation(
            [1] * 10, {}, ["business-plan", "logo-design"], recommended_addon_ids=["website-development"]
        )
        self.assertEqual(result["requestedServiceValue"], 1400)
        self.assertEqual(result["maximumSuggestedUpsellValue"], 1800)
        self.assertIsNone(result["estimatedUpsellValue"])
        self.assertIsNone(result["combinedOpportunity"])
        self.assertEqual(len(result["requestedBusinessAddons"]), 1)
        self.assertEqual(len(result["requestedMarketingAddons"]), 1)

    def test_verified_score_is_optional_and_preserves_self_report(self):
        result = calculate_evaluation([2] * 10, {}, [], [1] * 10)
        self.assertEqual(result["selfReportedScore"], 20)
        self.assertEqual(result["verifiedScore"], 10)
        self.assertEqual(result["scoreDifference"], 10)
        partial = calculate_evaluation([2] * 10, {}, [], [1] * 9 + [None])
        self.assertIsNone(partial["verifiedScore"])
        self.assertIsNone(partial["scoreDifference"])

    def test_rejects_bad_scores_and_overlapping_addons(self):
        with self.assertRaises(ValueError):
            calculate_evaluation([3] * 10, {}, [])
        with self.assertRaises(ValueError):
            calculate_evaluation([0] * 10, {}, ["logo-design"], recommended_addon_ids=["logo-design"])


if __name__ == "__main__":
    unittest.main()
