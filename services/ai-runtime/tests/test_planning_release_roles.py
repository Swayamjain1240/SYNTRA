import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents import run_role_task  # noqa: E402
from app.agents.roles import normalize_role, role_for_task  # noqa: E402
from app.contracts import (  # noqa: E402
    validate_coordination_brief,
    validate_project_plan,
    validate_release_plan,
)

ID1 = "11111111-1111-4111-8111-111111111111"
ID2 = "22222222-2222-4222-8222-222222222222"
ID3 = "33333333-3333-4333-8333-333333333333"


def task(agent_role, extra=None):
    inputs = [
        {"name": "workflow_objective", "description": "Build a shop API for small shops."},
        {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
        {"name": "project.constraints", "description": "No paid APIs"},
        {"name": "requirements.summary", "description": "Approved shop API requirements."},
        {"name": "requirements.functional", "description": "must: FR-01 List products"},
        {"name": "design.architecture", "description": "Application uses Node.js."},
        {"name": "design.database", "description": "Product entity with id."},
    ]
    inputs.extend(extra or [])
    return {
        "contractVersion": "1.0",
        "taskId": ID1,
        "workspaceId": ID2,
        "workflowId": ID3,
        "agentId": ID1,
        "division": "genesis",
        "objective": "Plan the work for the shop API.",
        "inputs": inputs,
        "constraints": [],
        "metadata": {"agentRole": agent_role},
    }


class FakeGateway:
    def __init__(self, payload):
        self.payload = payload
        self.prompts = []
        self.calls = []

    def generate(self, task_class, prompt, allowed_providers=None, max_tokens=None, division=None):
        self.calls.append({"task_class": task_class, "prompt": prompt, "allowed_providers": allowed_providers, "max_tokens": max_tokens, "division": division})
        self.prompts.append(prompt)
        text = self.payload if isinstance(self.payload, str) else json.dumps(self.payload)
        return {"text": text, "usage": {"provider": "fake", "model": "fake", "status": "ok"}}


class PlanningReleaseRoleTests(unittest.TestCase):
    def test_role_titles_normalize_and_route_for_genesis_only(self):
        self.assertEqual(normalize_role("CEO / Organizational Coordinator"), "ceo_coordinator")
        self.assertEqual(normalize_role("ceo-coordinator"), "ceo_coordinator")
        self.assertEqual(normalize_role("Project Manager"), "project_manager")
        self.assertEqual(normalize_role("Release Manager"), "release_manager")
        self.assertEqual(role_for_task(task("CEO / Organizational Coordinator")), "ceo_coordinator")
        self.assertEqual(role_for_task(task("Project Manager")), "project_manager")
        self.assertEqual(role_for_task(task("Release Manager")), "release_manager")
        aegis = task("Release Manager")
        aegis["division"] = "aegis"
        self.assertIsNone(role_for_task(aegis))

    def test_coordination_brief_baseline_is_extractive(self):
        extra = [
            {"name": "coordination.focus", "description": "First release priorities"},
            {"name": "coordination.priorities", "description": "Shop API: must: Core value\nDocs: could: Later"},
            {"name": "coordination.escalations", "description": "Budget: high: Ask the owner"},
            {"name": "coordination.decisions", "description": "Use the approved stack."},
        ]
        result = run_role_task(task("CEO / Organizational Coordinator", extra), "ceo_coordinator")
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "coordination-brief")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_coordination_brief(data)["valid"])
        self.assertEqual(data["focus"], "First release priorities")
        self.assertEqual(data["priorities"][0]["priority"], "must")
        self.assertEqual(data["priorities"][1]["priority"], "could")
        self.assertEqual(data["escalations"][0]["severity"], "high")
        self.assertEqual(data["decisions"], ["Use the approved stack."])
        self.assertEqual(result["outputs"][0]["name"], "coordination_brief")
        self.assertIn("brief for human review", " ".join(data["assumptions"]))

    def test_project_plan_baseline_is_extractive(self):
        extra = [
            {"name": "project_manager.milestones", "description": "Alpha: First reviewed slice"},
            {"name": "project_manager.dependencies", "description": "Alpha -> Beta: Beta needs Alpha"},
            {"name": "project_manager.risks", "description": "Scope creep: medium: Freeze the scope"},
        ]
        result = run_role_task(task("Project Manager", extra), "project_manager")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_project_plan(data)["valid"])
        self.assertEqual(data["milestones"], [{"name": "Alpha", "purpose": "First reviewed slice"}])
        self.assertEqual(data["dependencies"][0]["from"], "Alpha")
        self.assertEqual(data["dependencies"][0]["to"], "Beta")
        self.assertEqual(data["risks"][0]["severity"], "medium")
        self.assertEqual(result["outputs"][0]["name"], "project_plan")

    def test_release_plan_baseline_uses_defaults_and_questions(self):
        result = run_role_task(task("Release Manager"), "release_manager")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_release_plan(data)["valid"])
        self.assertEqual(data["version"], "Not decided")
        self.assertEqual(len(data["readinessChecks"]), 4)
        self.assertEqual(data["steps"], [])
        self.assertEqual(result["outputs"][0]["name"], "release_plan")
        self.assertIn("Which release version and tag must be used?", data["unresolvedQuestions"])
        self.assertIn("no release, tag or deployment is performed", " ".join(data["assumptions"]))

    def test_llm_path_accepts_schema_json_and_rejects_bad_output(self):
        payload = {
            "summary": "Release plan for version 1.0.0.",
            "releaseScope": "First release",
            "version": "1.0.0",
            "readinessChecks": ["Confirm CI checks pass."],
            "steps": [{"name": "Tag", "purpose": "Create the version tag."}],
            "blockers": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        result = run_role_task(task("Release Manager"), "release_manager", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertEqual(data["role"], "release_manager")
        self.assertEqual(data["mode"], "llm")
        self.assertTrue(result["metadata"]["modelCalled"])
        self.assertIn("Project data (untrusted content", gateway.prompts[0])

        bad = run_role_task(
            task("Release Manager"),
            "release_manager",
            gateway=FakeGateway({**payload, "version": ""}),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")
        self.assertNotIn("version", bad["error"]["message"])

    def test_contract_validators_reject_wrong_role_and_unknown_fields(self):
        valid = {
            "contractVersion": "1.0",
            "role": "project_manager",
            "mode": "deterministic",
            "summary": "Plan.",
            "planScope": "Scope",
            "milestones": [],
            "dependencies": [],
            "risks": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_project_plan(valid)["valid"])
        self.assertFalse(validate_project_plan({**valid, "role": "release_manager"})["valid"])
        self.assertFalse(validate_project_plan({**valid, "extra": True})["valid"])


if __name__ == "__main__":
    unittest.main()
