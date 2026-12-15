import unittest
from unittest.mock import patch

from census_explorer import hospital_handoff as handoff


def example(number, branch="claude/test", draft=True, repo=handoff.REPO):
    return dict(number=number, draft=draft, head=dict(ref=branch, sha="a", repo={"full_name": repo}),
                base=dict(ref="review/atlas-workbench", sha="b"))


class HandoffTests(unittest.TestCase):
    def test_default_ignores_forks_and_other_branches(self):
        prs = [example(9), example(15, repo="other/fork"), example(7, branch="codex/test")]
        self.assertEqual(set(handoff.snapshot(prs, [])), {9})
        self.assertEqual(set(handoff.snapshot(prs, [7, 15])), {7})

    def test_missing_or_draft_never_counts_as_ready(self):
        first = example(9, draft=False)
        with patch.object(handoff, "open_pulls", side_effect=[
                [first], [first, example(10)], [first, example(10, draft=False)]]), \
                patch.object(handoff.time, "sleep") as sleep, patch("builtins.print"):
            handoff.watch([9, 10], 120)
            self.assertEqual(sleep.call_count, 2)

    def test_single_check_does_not_sleep(self):
        with patch.object(handoff, "open_pulls", return_value=[]), \
                patch.object(handoff.time, "sleep") as sleep, patch("builtins.print"):
            handoff.watch([11], 0)
            sleep.assert_not_called()
