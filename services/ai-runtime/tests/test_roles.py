import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.agents import run_default_task, run_role_task  # noqa: E402
from app.agents.roles import normalize_role, role_for_task  # noqa: E402
from app.config import RuntimeConfig  # noqa: E402
from app.contracts import (  # noqa: E402
    validate_agent_result,
    validate_ai_integration,
    validate_architecture_proposal,
    validate_backend_implementation,
    validate_cloud_deployment,
    validate_code_review,
    validate_data_pipeline,
    validate_database_proposal,
    validate_devops_automation,
    validate_documentation_plan,
    validate_frontend_implementation,
    validate_performance_plan,
    validate_product_brief,
    validate_qa_test_plan,
    validate_requirements_baseline,
    validate_security_review,
)
from app.llm.gateway import LlmError  # noqa: E402
from app.main import create_app  # noqa: E402

ID1 = "11111111-1111-4111-8111-111111111111"
ID2 = "22222222-2222-4222-8222-222222222222"
ID3 = "33333333-3333-4333-8333-333333333333"
TOKEN = "test-internal-token-0123456789"
CONFIG = RuntimeConfig(
    app_name="SYNTRA",
    app_env="local",
    port=8000,
    execution_timeout_seconds=5,
    execution_memory_limit_mb=512,
    execution_cpu_limit=1.0,
    execution_network_enabled=False,
)


def task(**overrides):
    data = {
        "contractVersion": "1.0",
        "taskId": ID1,
        "workspaceId": ID2,
        "workflowId": ID3,
        "agentId": ID1,
        "division": "genesis",
        "objective": "Plan the backend work for a local-first shop API.",
        "inputs": [
            {"name": "workflow_objective", "description": "Build a shop API for small shops."},
            {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
            {"name": "project.constraints", "description": "No paid APIs\nLocal-first"},
        ],
        "constraints": ["Do not change the public API."],
        "metadata": {"agentRole": "Product Manager"},
    }
    data.update(overrides)
    return data


def valid_usage(status="ok", error=None):
    return {
        "provider": "bansos",
        "model": "plan-model",
        "taskClass": "planning",
        "status": status,
        "promptTokens": 10,
        "completionTokens": 5,
        "totalTokens": 15,
        "tokensEstimated": False,
        "latencyMs": 120,
        "estimatedCostUsd": 0.0,
        "costEstimated": True,
        "attempts": 1,
        "requestId": "req-1",
        "errorCode": error,
        "redacted": False,
    }


def llm_brief(**overrides):
    data = {
        "contractVersion": "1.0",
        "role": "product_manager",
        "mode": "llm",
        "summary": "Product brief for a shop API.",
        "goals": ["Let small shops sell products online."],
        "targetUsers": ["Small shop owners"],
        "features": [{"name": "Product list", "priority": "must", "value": "Shows the catalogue."}],
        "successMetrics": ["A shop can publish a product."],
        "assumptions": ["PostgreSQL is available."],
        "openQuestions": ["Which payment provider is allowed?"],
    }
    data.update(overrides)
    return data


class FakeGateway:
    def __init__(self, result=None, error=None):
        self.result = result
        self.error = error
        self.calls = []

    def generate(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.result


class RoleRoutingTests(unittest.TestCase):
    def test_role_is_read_from_genesis_task_metadata_only(self):
        self.assertEqual(normalize_role("Product Manager"), "product_manager")
        self.assertEqual(normalize_role("business-analyst"), "business_analyst")
        self.assertEqual(normalize_role("business analyst"), "business_analyst")
        self.assertIsNone(normalize_role("Unknown Role"))
        self.assertIsNone(normalize_role(None))
        self.assertEqual(role_for_task(task()), "product_manager")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Business Analyst"})), "business_analyst")
        self.assertEqual(normalize_role("System Architect"), "system_architect")
        self.assertEqual(normalize_role("Frontend Engineer"), "frontend_engineer")
        self.assertEqual(normalize_role("Backend Engineer"), "backend_engineer")
        self.assertEqual(normalize_role("AI Engineer"), "ai_engineer")
        self.assertEqual(normalize_role("ai-engineer"), "ai_engineer")
        self.assertEqual(normalize_role("Data Engineer"), "data_engineer")
        self.assertEqual(normalize_role("data engineer"), "data_engineer")
        self.assertIsNone(normalize_role("ML Engineer"))
        self.assertEqual(normalize_role("database-architect"), "database_architect")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "System Architect"})), "system_architect")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "database architect"})), "database_architect")
        self.assertEqual(normalize_role("Frontend Engineer"), "frontend_engineer")
        self.assertEqual(normalize_role("frontend-engineer"), "frontend_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Frontend Engineer"})), "frontend_engineer")
        self.assertEqual(normalize_role("Backend Engineer"), "backend_engineer")
        self.assertEqual(normalize_role("backend-engineer"), "backend_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Backend Engineer"})), "backend_engineer")
        self.assertEqual(normalize_role("DevOps Engineer"), "devops_engineer")
        self.assertEqual(normalize_role("devops-engineer"), "devops_engineer")
        self.assertEqual(normalize_role("Cloud Engineer"), "cloud_engineer")
        self.assertEqual(normalize_role("cloud engineer"), "cloud_engineer")
        self.assertEqual(normalize_role("Security Engineer"), "security_engineer")
        self.assertEqual(normalize_role("security-engineer"), "security_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "DevOps Engineer"})), "devops_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Cloud Engineer"})), "cloud_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Security Engineer"})), "security_engineer")
        self.assertEqual(normalize_role("QA Engineer"), "qa_engineer")
        self.assertEqual(normalize_role("qa-engineer"), "qa_engineer")
        self.assertEqual(normalize_role("Performance Engineer"), "performance_engineer")
        self.assertEqual(normalize_role("performance-engineer"), "performance_engineer")
        self.assertEqual(normalize_role("Code Reviewer"), "code_reviewer")
        self.assertEqual(normalize_role("code-reviewer"), "code_reviewer")
        self.assertEqual(normalize_role("Documentation Engineer"), "documentation_engineer")
        self.assertEqual(normalize_role("documentation engineer"), "documentation_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "QA Engineer"})), "qa_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Performance Engineer"})), "performance_engineer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Code Reviewer"})), "code_reviewer")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Documentation Engineer"})), "documentation_engineer")
        self.assertIsNone(role_for_task(task(division="aegis")))
        self.assertIsNone(role_for_task(task(metadata={"agentRole": "Workflow Agent"})))
        self.assertIsNone(role_for_task(task(metadata="bad")))
        self.assertIsNone(role_for_task(task(metadata=None)))


class DeterministicRoleTests(unittest.TestCase):
    def test_product_brief_baseline_is_valid_and_deterministic(self):
        result = run_role_task(task(), "product_manager")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "product_manager")
        self.assertEqual(meta["roleSchema"], "product-brief")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertNotIn("llm", meta)
        self.assertEqual(result["outputs"][0]["name"], "product_brief")
        self.assertEqual(result["outputs"][0]["kind"], "json")
        brief = meta["structuredOutput"]["data"]
        self.assertTrue(validate_product_brief(brief)["valid"], brief)
        self.assertEqual(brief["mode"], "deterministic")
        self.assertEqual(brief["goals"], ["Build a shop API for small shops."])
        self.assertEqual(brief["features"][0]["priority"], "must")
        self.assertEqual(brief["targetUsers"], [])
        self.assertEqual(brief["assumptions"][0], "Stack preference: Node.js, PostgreSQL")
        self.assertIn("Who are the target users?", brief["openQuestions"])
        self.assertIn("Which measurable outcomes define success?", brief["openQuestions"])
        self.assertNotIn("Which technology stack is preferred?", brief["openQuestions"])
        self.assertNotIn("Which technology stack is preferred?", brief["assumptions"])
        self.assertLessEqual(len(result["summary"]), 4000)
        self.assertLessEqual(len(result["outputs"][0]["summary"]), 2000)
        # Same input gives the same baseline.
        self.assertEqual(run_role_task(task(), "product_manager")["metadata"]["structuredOutput"], meta["structuredOutput"])

    def test_product_brief_uses_explicit_inputs_and_priority_prefixes(self):
        data = task(
            metadata={"agentRole": "product_manager"},
            inputs=[
                {"name": "requirements.idea", "description": "Sell products online. Send invoices by email."},
                {"name": "project.stack", "description": "Node.js"},
                {"name": "requirements.features", "description": "- should: Invoice email\n- could: Discount codes\n- must: Product list"},
                {"name": "requirements.target_users", "description": "Small shop owners\nMarket sellers"},
                {"name": "requirements.success_metrics", "description": "[\"Ten shops publish a product\", \"No unpaid invoices\"]"},
                {"name": "requirements.open_questions", "description": "Which payment provider?"},
            ],
        )
        result = run_role_task(data, "product_manager")
        brief = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_product_brief(brief)["valid"], brief)
        self.assertEqual(len(brief["goals"]), 2)
        self.assertEqual([f["name"] for f in brief["features"]], ["Invoice email", "Discount codes", "Product list"])
        self.assertEqual([f["priority"] for f in brief["features"]], ["should", "could", "must"])
        self.assertEqual(brief["targetUsers"], ["Small shop owners", "Market sellers"])
        self.assertEqual(brief["successMetrics"], ["Ten shops publish a product", "No unpaid invoices"])
        self.assertEqual(brief["openQuestions"], ["Which payment provider?"])
        self.assertNotIn("Who are the target users?", brief["openQuestions"])

    def test_requirements_baseline_is_valid_and_maps_ids_and_categories(self):
        data = task(
            metadata={"agentRole": "Business Analyst"},
            inputs=[
                {"name": "requirements.idea", "description": "Build a local-first shop API."},
                {"name": "project.stack", "description": "Node.js"},
                {"name": "requirements.functional", "description": "must: List products\nshould: Create orders\nUsers can cancel orders"},
                {"name": "requirements.non_functional", "description": "security: No secret in logs\nperformance: Search answers in 2 seconds\nKeep the code modular"},
            ],
        )
        result = run_role_task(data, "business_analyst")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "requirements-baseline")
        self.assertEqual(result["outputs"][0]["name"], "requirements_baseline")
        baseline = meta["structuredOutput"]["data"]
        self.assertTrue(validate_requirements_baseline(baseline)["valid"], baseline)
        self.assertEqual([f["id"] for f in baseline["functionalRequirements"]], ["FR-01", "FR-02", "FR-03"])
        self.assertEqual([f["priority"] for f in baseline["functionalRequirements"]], ["must", "should", "could"])
        self.assertEqual(baseline["functionalRequirements"][0]["title"], "List products")
        self.assertEqual(len(baseline["functionalRequirements"][0]["acceptanceCriteria"]), 2)
        self.assertEqual(
            [(n["id"], n["category"]) for n in baseline["nonFunctionalRequirements"]],
            [("NFR-01", "security"), ("NFR-02", "performance"), ("NFR-03", "maintainability")],
        )
        self.assertEqual(baseline["constraints"], ["Do not change the public API."])
        self.assertEqual(baseline["assumptions"][0], "Stack preference: Node.js")
        self.assertEqual(baseline["unresolvedQuestions"], [])

    def test_baseline_uses_idea_sentences_and_marks_unknowns(self):
        data = task(
            metadata={"agentRole": "Business Analyst"},
            inputs=[{"name": "requirements.idea", "description": "Track tasks. Show daily reports."}],
            constraints=[],
        )
        baseline = run_role_task(data, "business_analyst")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_requirements_baseline(baseline)["valid"], baseline)
        self.assertEqual([f["title"] for f in baseline["functionalRequirements"]], ["Track tasks.", "Show daily reports."])
        self.assertEqual([f["priority"] for f in baseline["functionalRequirements"]], ["must", "should"])
        self.assertEqual(baseline["nonFunctionalRequirements"], [])
        self.assertIn("Which technology stack is preferred?", baseline["unresolvedQuestions"])
        self.assertIn("Which constraints apply to the project?", baseline["unresolvedQuestions"])


class ArchitectRoleTests(unittest.TestCase):
    def test_architecture_baseline_is_valid_and_lists_dependencies_and_questions(self):
        data = task(
            metadata={"agentRole": "System Architect"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products\nshould: Create orders"},
                {"name": "requirements.non_functional", "description": "security: No secrets in logs"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL\nNode.js"},
                {"name": "requirements.unresolved_questions", "description": "Which payment provider?"},
            ],
        )
        result = run_role_task(data, "system_architect")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "system_architect")
        self.assertEqual(meta["roleSchema"], "architecture-proposal")
        self.assertEqual(result["outputs"][0]["name"], "architecture_proposal")
        proposal = meta["structuredOutput"]["data"]
        self.assertTrue(validate_architecture_proposal(proposal)["valid"], proposal)
        self.assertEqual([c["name"] for c in proposal["components"]], ["Application", "Node.js", "PostgreSQL"])
        self.assertEqual(proposal["components"][0]["technology"], "Node.js, PostgreSQL")
        self.assertEqual(proposal["components"][0]["responsibility"], "List products")
        self.assertEqual([d["title"] for d in proposal["decisions"]], ["Technology stack", "Component boundaries"])
        self.assertEqual(
            [(d["from"], d["to"]) for d in proposal["dependencies"]],
            [("Application", "Node.js"), ("Application", "PostgreSQL")],
        )
        self.assertIn("Which payment provider?", proposal["unresolvedQuestions"])
        self.assertIn("Which interfaces and data flows connect the components?", proposal["unresolvedQuestions"])
        self.assertNotIn("Which non-functional requirements constrain the architecture?", proposal["unresolvedQuestions"])
        self.assertEqual(proposal["assumptions"][0], "Stack preference: Node.js, PostgreSQL")

    def test_architecture_baseline_without_stack_proposes_application_placeholder(self):
        data = task(metadata={"agentRole": "System Architect"}, inputs=[], constraints=[])
        proposal = run_role_task(data, "system_architect")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_architecture_proposal(proposal)["valid"], proposal)
        self.assertEqual([c["name"] for c in proposal["components"]], ["Application"])
        self.assertEqual(proposal["components"][0]["technology"], "Not decided")
        self.assertEqual(proposal["dependencies"], [])
        self.assertIn("Which technology stack is preferred?", proposal["unresolvedQuestions"])
        self.assertEqual(proposal["assumptions"][0], "No technology stack preference was provided.")

    def test_database_baseline_parses_entities_relationships_queries_and_engine(self):
        data = task(
            metadata={"agentRole": "Database Architect"},
            inputs=[
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "requirements.non_functional", "description": "security: No secrets in logs"},
                {"name": "design.entities", "description": "Product: id:uuid, name:text, price\nOrder: id:uuid"},
                {"name": "design.relationships", "description": "Order -> Product [many_to_many]: includes items"},
                {"name": "design.queries", "description": "List products: Read products for the catalogue"},
                {"name": "requirements.open_questions", "description": "Which payment provider?"},
            ],
        )
        result = run_role_task(data, "database_architect")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "database_architect")
        self.assertEqual(meta["roleSchema"], "database-proposal")
        self.assertEqual(result["outputs"][0]["name"], "database_proposal")
        proposal = meta["structuredOutput"]["data"]
        self.assertTrue(validate_database_proposal(proposal)["valid"], proposal)
        self.assertEqual([e["name"] for e in proposal["entities"]], ["Product", "Order"])
        self.assertEqual(
            [(f["name"], f["type"], f["nullable"]) for f in proposal["entities"][0]["fields"]],
            [("id", "uuid", False), ("name", "text", False), ("price", "Not decided", False)],
        )
        self.assertEqual(
            proposal["relationships"],
            [{"from": "Order", "to": "Product", "cardinality": "many_to_many", "description": "includes items"}],
        )
        self.assertEqual(proposal["queryPatterns"], [{"name": "List products", "description": "Read products for the catalogue"}])
        self.assertEqual(proposal["assumptions"][0], "Database engine from stack preference: PostgreSQL")
        self.assertIn("Which payment provider?", proposal["unresolvedQuestions"])
        self.assertEqual(len(proposal["integrityRules"]), 2)

    def test_database_baseline_without_design_inputs_asks_questions(self):
        data = task(metadata={"agentRole": "Database Architect"}, inputs=[], constraints=[])
        proposal = run_role_task(data, "database_architect")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_database_proposal(proposal)["valid"], proposal)
        self.assertEqual(proposal["entities"], [])
        self.assertEqual(proposal["relationships"], [])
        self.assertEqual(proposal["queryPatterns"], [])
        for question in (
            "Which database engine is preferred?",
            "Which entities and fields does the data model need?",
            "Which relationships connect the entities?",
            "Which query patterns must be supported?",
        ):
            self.assertIn(question, proposal["unresolvedQuestions"])

    def test_llm_architecture_and_database_outputs_are_checked_against_their_schemas(self):
        architecture = {
            "contractVersion": "1.0",
            "role": "system_architect",
            "mode": "deterministic",
            "summary": "Architecture for a shop API.",
            "components": [{"name": "Application", "responsibility": "Serve requests.", "technology": "Node.js"}],
            "decisions": [{"title": "Stack", "choice": "Node.js", "rationale": "Given stack."}],
            "dependencies": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(architecture), "usage": valid_usage()})
        res = run_role_task(task(metadata={"agentRole": "System Architect"}), "system_architect", gateway=gateway)
        self.assertEqual(res["status"], "SUCCEEDED")
        self.assertEqual(res["metadata"]["mode"], "llm")
        self.assertTrue(validate_architecture_proposal(res["metadata"]["structuredOutput"]["data"])["valid"])
        self.assertIn("System Architect", gateway.calls[0]["prompt"])

        database = {
            "contractVersion": "1.0",
            "role": "database_architect",
            "mode": "deterministic",
            "summary": "Database for a shop API.",
            "entities": [
                {
                    "name": "Product",
                    "description": "A product.",
                    "fields": [{"name": "id", "type": "uuid", "nullable": False}],
                }
            ],
            "relationships": [],
            "integrityRules": [],
            "queryPatterns": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(database), "usage": valid_usage()})
        res = run_role_task(task(metadata={"agentRole": "Database Architect"}), "database_architect", gateway=gateway)
        self.assertEqual(res["status"], "SUCCEEDED")
        self.assertEqual(res["metadata"]["roleSchema"], "database-proposal")
        self.assertTrue(validate_database_proposal(res["metadata"]["structuredOutput"]["data"])["valid"])

        bad = FakeGateway(result={"text": json.dumps({**architecture, "components": []}), "usage": valid_usage()})
        failed = run_role_task(task(metadata={"agentRole": "System Architect"}), "system_architect", gateway=bad)
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        bad_entity = {"name": "Product", "description": "A product", "fields": [{"name": "id", "type": "uuid"}]}
        bad_db = FakeGateway(
            result={"text": json.dumps({**database, "entities": [bad_entity]}), "usage": valid_usage()}
        )
        failed_db = run_role_task(task(metadata={"agentRole": "Database Architect"}), "database_architect", gateway=bad_db)
        self.assertEqual(failed_db["error"]["code"], "invalid_role_output")


class FrontendRoleTests(unittest.TestCase):
    def frontend_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Frontend Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products\nshould: Create orders"},
                {"name": "requirements.non_functional", "description": "security: No secrets in logs"},
                {"name": "project.stack", "description": "React\nVite\nNode.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and React components."},
                {"name": "design.database", "description": "Database proposal with Product and Order entities."},
                {"name": "frontend.routes", "description": "/products: Show the product catalogue\n/orders/:id: Show one order"},
                {"name": "frontend.components", "description": "Header: Show the app title and navigation\nApp: Application shell"},
                {"name": "frontend.api_calls", "description": "GET /products: List products\nPOST /orders: Create an order"},
                {"name": "frontend.tests", "description": "Product list renders products.\nOrder page shows an error on failure."},
                {"name": "requirements.unresolved_questions", "description": "Which payment provider?"},
            ],
        )
        data.update(overrides)
        return data

    def test_frontend_baseline_is_valid_and_uses_design_and_frontend_inputs(self):
        result = run_role_task(self.frontend_task(), "frontend_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "frontend_engineer")
        self.assertEqual(meta["roleSchema"], "frontend-implementation")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "frontend_implementation")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_frontend_implementation(plan)["valid"], plan)
        self.assertEqual(plan["framework"], "React")
        self.assertEqual(
            [(r["path"], r["name"], r["purpose"]) for r in plan["routes"]],
            [("/products", "Products", "Show the product catalogue"), ("/orders/:id", "Orders", "Show one order")],
        )
        self.assertEqual(
            [(c["name"], c["file"], c["responsibility"]) for c in plan["components"]],
            [("Header", "src/components/header.jsx", "Show the app title and navigation"), ("App", "src/App.jsx", "Application shell")],
        )
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["index.html", "src/main.jsx", "src/components/header.jsx", "src/App.jsx"],
        )
        self.assertEqual(
            plan["apiCalls"],
            [
                {"method": "GET", "path": "/products", "purpose": "List products"},
                {"method": "POST", "path": "/orders", "purpose": "Create an order"},
            ],
        )
        self.assertEqual(plan["tests"], ["Product list renders products.", "Order page shows an error on failure."])
        self.assertEqual(plan["assumptions"][0], "Frontend framework from stack preference: React")
        self.assertEqual(plan["assumptions"][-1], "Frontend output is a blueprint for review; no files are written yet.")
        self.assertIn("Which payment provider?", plan["unresolvedQuestions"])
        self.assertNotIn("Which frontend framework and styling approach are preferred?", plan["unresolvedQuestions"])
        self.assertNotIn("Which pages and routes does the frontend need?", plan["unresolvedQuestions"])
        self.assertIn("Confirm the page routes, component boundaries and API calls.", plan["unresolvedQuestions"])
        self.assertEqual(run_role_task(self.frontend_task(), "frontend_engineer")["metadata"]["structuredOutput"], meta["structuredOutput"])

    def test_frontend_baseline_without_inputs_builds_home_blueprint_and_questions(self):
        data = task(metadata={"agentRole": "Frontend Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "frontend_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_frontend_implementation(plan)["valid"], plan)
        self.assertEqual(plan["framework"], "Not decided")
        self.assertEqual([r["path"] for r in plan["routes"]], ["/"])
        self.assertEqual([r["name"] for r in plan["routes"]], ["Home"])
        self.assertEqual([c["name"] for c in plan["components"]], ["App"])
        self.assertEqual(plan["components"][0]["file"], "src/App.js")
        self.assertEqual([f["path"] for f in plan["files"]], ["index.html", "src/main.js", "src/App.js"])
        self.assertEqual(plan["apiCalls"], [])
        self.assertEqual(plan["tests"], ["Route / renders without errors.", "A failed API call shows a clear error message."])
        self.assertEqual(plan["assumptions"][0], "No frontend framework was named in the stack preference.")
        for question in (
            "Which frontend framework and styling approach are preferred?",
            "Which pages and routes does the frontend need?",
            "Which components and page boundaries should the frontend use?",
            "Which backend API endpoints does the frontend call?",
            "Which accessibility, performance and browser requirements apply?",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_frontend_baseline_derives_page_components_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Frontend Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Vue"},
                {"name": "frontend.routes", "description": "/catalogue: Show the catalogue\n/invalid path: Ignored"},
                {"name": "frontend.files", "description": "src/main.js: Mount the app\n../secret.txt: Bad path\n/abs.txt: Bad path"},
                {"name": "frontend.framework", "description": "Vue 3"},
            ],
        )
        plan = run_role_task(data, "frontend_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_frontend_implementation(plan)["valid"], plan)
        self.assertEqual(plan["framework"], "Vue 3")
        self.assertEqual([c["name"] for c in plan["components"]], ["App", "CataloguePage"])
        self.assertEqual(plan["components"][1]["file"], "src/pages/catalogue-page.js")
        self.assertEqual([f["path"] for f in plan["files"]], ["src/main.js"])

    def test_llm_frontend_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "frontend_engineer",
            "mode": "deterministic",
            "summary": "Frontend for a shop API.",
            "framework": "React",
            "routes": [{"path": "/", "name": "Home", "purpose": "Show products."}],
            "components": [{"name": "App", "responsibility": "Shell.", "file": "src/App.jsx"}],
            "files": [{"path": "src/App.jsx", "purpose": "Component source."}],
            "apiCalls": [],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Frontend Engineer"}), "frontend_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "frontend-implementation")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_frontend_implementation(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Frontend Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])

        bad_path = {**payload, "files": [{"path": "src/../secret.txt", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "Frontend Engineer"}),
            "frontend_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret", json.dumps(failed))

        bad_routes = {**payload, "routes": []}
        invalid = run_role_task(
            task(metadata={"agentRole": "Frontend Engineer"}),
            "frontend_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_routes), "usage": valid_usage()}),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class BackendRoleTests(unittest.TestCase):
    def backend_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Backend Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products\nshould: Create orders"},
                {"name": "requirements.non_functional", "description": "security: No secrets in logs"},
                {"name": "project.stack", "description": "Node.js\nExpress\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {"name": "design.database", "description": "Database proposal with Product and Order entities."},
                {"name": "design.entities", "description": "Product: id:uuid, name:text\nOrder: id:uuid"},
                {"name": "backend.endpoints", "description": "GET /products: List products\nPOST /orders: Create an order"},
                {"name": "backend.integrations", "description": "Payment gateway\nEmail service"},
                {"name": "backend.tests", "description": "Product list returns products.\nOrder create validates input."},
                {"name": "requirements.unresolved_questions", "description": "Which payment provider?"},
            ],
        )
        data.update(overrides)
        return data

    def test_backend_baseline_is_valid_and_uses_design_and_backend_inputs(self):
        result = run_role_task(self.backend_task(), "backend_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "backend_engineer")
        self.assertEqual(meta["roleSchema"], "backend-implementation")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "backend_implementation")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_backend_implementation(plan)["valid"], plan)
        self.assertEqual(plan["runtime"], "Node.js")
        self.assertEqual(
            [(e["method"], e["path"], e["purpose"]) for e in plan["endpoints"]],
            [("GET", "/products", "List products"), ("POST", "/orders", "Create an order")],
        )
        self.assertEqual([(m["name"], m["path"]) for m in plan["modules"]], [
            ("Product", "src/modules/product.js"),
            ("Order", "src/modules/order.js"),
        ])
        self.assertEqual(plan["modules"][0]["responsibility"], "Domain logic and service integration for Product.")
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["src/server.js", "src/modules/product.js", "src/modules/order.js"],
        )
        self.assertEqual(plan["integrations"], ["Payment gateway", "Email service"])
        self.assertEqual(plan["tests"], ["Product list returns products.", "Order create validates input."])
        self.assertEqual(plan["assumptions"][0], "Backend runtime from stack preference: Node.js")
        self.assertEqual(plan["assumptions"][-1], "Backend output is a blueprint for review; no files are written yet.")
        self.assertIn("Which payment provider?", plan["unresolvedQuestions"])
        for question in (
            "Which backend runtime and framework are preferred?",
            "Which API endpoints does the backend expose?",
            "Which backend modules and service boundaries should the service use?",
            "Which services and external integrations does the backend use?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Confirm the API endpoints, module boundaries and integrations.", plan["unresolvedQuestions"])
        self.assertEqual(run_role_task(self.backend_task(), "backend_engineer")["metadata"]["structuredOutput"], meta["structuredOutput"])

    def test_backend_baseline_without_inputs_builds_service_blueprint_and_questions(self):
        data = task(metadata={"agentRole": "Backend Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "backend_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_backend_implementation(plan)["valid"], plan)
        self.assertEqual(plan["runtime"], "Not decided")
        self.assertEqual(plan["endpoints"], [])
        self.assertEqual([(m["name"], m["path"]) for m in plan["modules"]], [("Service", "src/service.js")])
        self.assertEqual([f["path"] for f in plan["files"]], ["src/server.js", "src/service.js"])
        self.assertEqual(plan["integrations"], [])
        self.assertEqual(plan["tests"], ["A failed dependency returns a controlled error."])
        self.assertEqual(plan["assumptions"][0], "No backend runtime was named in the stack preference.")
        for question in (
            "Which backend runtime and framework are preferred?",
            "Which API endpoints does the backend expose?",
            "Which backend modules and service boundaries should the service use?",
            "Which services and external integrations does the backend use?",
            "Which security, performance and reliability requirements apply to the backend?",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_backend_baseline_uses_explicit_modules_runtime_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Backend Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Python\nFastAPI\nPostgreSQL"},
                {"name": "backend.modules", "description": "Users: Manage user accounts\nAuth: Handle login tokens"},
                {"name": "backend.endpoints", "description": "PATCH /users/:id: Update a user profile\nDELETE users: Ignored"},
                {"name": "backend.files", "description": "app/main.py: Application entry\n../secret.py: Bad path\n/abs.py: Bad path"},
            ],
        )
        plan = run_role_task(data, "backend_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_backend_implementation(plan)["valid"], plan)
        self.assertEqual(plan["runtime"], "Python")
        self.assertEqual([(m["name"], m["path"]) for m in plan["modules"]], [
            ("Users", "src/modules/users.py"),
            ("Auth", "src/modules/auth.py"),
        ])
        self.assertEqual([(e["method"], e["path"]) for e in plan["endpoints"]], [("PATCH", "/users/:id")])
        self.assertEqual(plan["tests"], ["PATCH /users/:id returns a valid response.", "A failed dependency returns a controlled error."])
        self.assertEqual([f["path"] for f in plan["files"]], ["app/main.py"])

    def test_llm_backend_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "backend_engineer",
            "mode": "deterministic",
            "summary": "Backend for a shop API.",
            "runtime": "Node.js",
            "endpoints": [{"method": "GET", "path": "/products", "purpose": "List products."}],
            "modules": [{"name": "Product", "responsibility": "Logic.", "path": "src/modules/product.js"}],
            "files": [{"path": "src/server.js", "purpose": "Server entry."}],
            "integrations": [],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Backend Engineer"}), "backend_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "backend-implementation")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_backend_implementation(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Backend Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])

        bad_path = {
            **payload,
            "modules": [{"name": "Product", "responsibility": "Logic.", "path": "src/../product.js"}],
        }
        failed = run_role_task(
            task(metadata={"agentRole": "Backend Engineer"}),
            "backend_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("product.js", json.dumps(failed))

        invalid = run_role_task(
            task(metadata={"agentRole": "Backend Engineer"}),
            "backend_engineer",
            gateway=FakeGateway(result={"text": json.dumps({**payload, "modules": []}), "usage": valid_usage()}),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class AiRoleTests(unittest.TestCase):
    def ai_task(self, **overrides):
        data = task(
            metadata={"agentRole": "AI Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "privacy: Do not send customer data to providers"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {
                    "name": "ai.features",
                    "description": "Product description: Write a short product summary\nSupport assistant: Suggest help articles",
                },
                {"name": "ai.workflows", "description": "Catalogue Q&A: Answer questions about products"},
                {"name": "ai.tests", "description": "Product description validates output.\nGateway failure returns a safe error."},
                {"name": "requirements.unresolved_questions", "description": "Which model provider is allowed?"},
            ],
        )
        data.update(overrides)
        return data

    def test_ai_baseline_is_valid_and_uses_design_and_ai_inputs(self):
        result = run_role_task(self.ai_task(), "ai_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "ai_engineer")
        self.assertEqual(meta["roleSchema"], "ai-integration")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "ai_integration")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_ai_integration(plan)["valid"], plan)
        self.assertEqual(plan["modelAccess"], "SYNTRA LLM Gateway")
        self.assertEqual(
            [(f["name"], f["purpose"]) for f in plan["features"]],
            [("Product description", "Write a short product summary"), ("Support assistant", "Suggest help articles")],
        )
        self.assertEqual(plan["workflows"], [{"name": "Catalogue Q&A", "purpose": "Answer questions about products"}])
        self.assertEqual(len(plan["guardrails"]), 4)
        self.assertEqual(plan["guardrails"][0], "All model calls go through the LLM Gateway.")
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["src/ai/gateway-client.js", "src/ai/features/product-description.js", "src/ai/features/support-assistant.js"],
        )
        self.assertEqual(plan["tests"], ["Product description validates output.", "Gateway failure returns a safe error."])
        self.assertEqual(plan["assumptions"][0], "Model access uses the SYNTRA LLM Gateway.")
        self.assertEqual(plan["assumptions"][-1], "AI integration output is a blueprint for review; no files are written yet.")
        self.assertIn("Which model provider is allowed?", plan["unresolvedQuestions"])
        self.assertIn("Which model and task class should each AI feature use?", plan["unresolvedQuestions"])
        for question in (
            "Which AI features need model or agent support?",
            "Which LLM or agent workflows should the AI features use?",
            "Which privacy, cost and latency limits apply to AI features?",
            "Which approved requirements need AI support?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Confirm the AI feature list, model access path and guardrails.", plan["unresolvedQuestions"])
        self.assertEqual(run_role_task(self.ai_task(), "ai_engineer")["metadata"]["structuredOutput"], meta["structuredOutput"])

    def test_ai_baseline_without_inputs_asks_questions_without_inventing_features(self):
        data = task(metadata={"agentRole": "AI Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "ai_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_ai_integration(plan)["valid"], plan)
        self.assertEqual(plan["modelAccess"], "SYNTRA LLM Gateway")
        self.assertEqual(plan["features"], [])
        self.assertEqual(plan["workflows"], [])
        self.assertEqual(len(plan["guardrails"]), 4)
        self.assertEqual([f["path"] for f in plan["files"]], ["src/ai/gateway-client.js"])
        self.assertEqual(plan["tests"], ["The gateway failure path returns a safe error."])
        self.assertEqual(plan["assumptions"][0], "Model access uses the SYNTRA LLM Gateway.")
        for question in (
            "Which AI features need model or agent support?",
            "Which LLM or agent workflows should the AI features use?",
            "Which privacy, cost and latency limits apply to AI features?",
            "Which approved requirements need AI support?",
            "Confirm the AI feature list, model access path and guardrails.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])
        self.assertNotIn("Which model and task class should each AI feature use?", plan["unresolvedQuestions"])

    def test_ai_baseline_uses_explicit_model_access_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "AI Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Python\nFastAPI"},
                {"name": "ai.model_access", "description": "Self-hosted model endpoint"},
                {"name": "ai.features", "description": "Chat: Answer product questions"},
                {"name": "ai.files", "description": "app/ai/client.py: Gateway client\n../secret.py: Bad path\n/abs.py: Bad path"},
            ],
        )
        plan = run_role_task(data, "ai_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_ai_integration(plan)["valid"], plan)
        self.assertEqual(plan["modelAccess"], "Self-hosted model endpoint")
        self.assertEqual([f["path"] for f in plan["files"]], ["app/ai/client.py"])
        self.assertEqual(
            plan["tests"],
            ["Chat returns a contract-valid response.", "The gateway failure path returns a safe error."],
        )
        self.assertEqual(plan["assumptions"][0], "Model access: Self-hosted model endpoint (confirm provider policy).")

    def test_llm_ai_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "ai_engineer",
            "mode": "deterministic",
            "summary": "AI integration for a shop API.",
            "modelAccess": "SYNTRA LLM Gateway",
            "features": [{"name": "Chat", "purpose": "Answer product questions."}],
            "workflows": [],
            "guardrails": ["All model calls go through the LLM Gateway."],
            "files": [{"path": "src/ai/gateway-client.js", "purpose": "Gateway client."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "AI Engineer"}), "ai_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "ai-integration")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_ai_integration(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("AI Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])

        bad_path = {**payload, "files": [{"path": "src/../secret.js", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "AI Engineer"}),
            "ai_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.js", json.dumps(failed))

        invalid = run_role_task(
            task(metadata={"agentRole": "AI Engineer"}),
            "ai_engineer",
            gateway=FakeGateway(
                result={"text": json.dumps({**payload, "features": [{"name": "Chat"}]}), "usage": valid_usage()}
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class DataRoleTests(unittest.TestCase):
    def data_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Data Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "privacy: No customer secrets in the warehouse"},
                {"name": "project.stack", "description": "Python\nFastAPI\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {
                    "name": "data.sources",
                    "description": "Orders: PostgreSQL: Read order events\nReviews: CSV upload: Read customer reviews",
                },
                {
                    "name": "data.transformations",
                    "description": "Clean orders: Remove test rows and duplicates\nAggregate daily sales: Sum order totals per day",
                },
                {
                    "name": "data.destinations",
                    "description": "Analytics warehouse: PostgreSQL: Store cleaned sales data\nReports API: HTTP: Serve sales reports",
                },
                {"name": "data.schedule", "description": "Every hour"},
                {"name": "data.tests", "description": "Clean orders removes duplicates."},
                {"name": "requirements.unresolved_questions", "description": "Which retention period is allowed?"},
            ],
        )
        data.update(overrides)
        return data

    def test_data_baseline_is_valid_and_uses_design_and_data_inputs(self):
        result = run_role_task(self.data_task(), "data_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "data_engineer")
        self.assertEqual(meta["roleSchema"], "data-pipeline")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "data_pipeline")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_data_pipeline(plan)["valid"], plan)
        self.assertEqual(plan["summary"], "Data pipeline plan with 2 sources, 2 transformations and 2 destinations.")
        self.assertEqual(plan["schedule"], "Every hour")
        self.assertEqual(
            [(s["name"], s["type"], s["purpose"]) for s in plan["sources"]],
            [("Orders", "PostgreSQL", "Read order events"), ("Reviews", "CSV upload", "Read customer reviews")],
        )
        self.assertEqual([t["name"] for t in plan["transformations"]], ["Clean orders", "Aggregate daily sales"])
        self.assertEqual(
            [(d["name"], d["type"]) for d in plan["destinations"]],
            [("Analytics warehouse", "PostgreSQL"), ("Reports API", "HTTP")],
        )
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["src/data/pipeline.py", "src/data/sources/orders.py", "src/data/sources/reviews.py"],
        )
        self.assertEqual(plan["tests"], ["Clean orders removes duplicates."])
        self.assertEqual(plan["assumptions"][0], "Pipeline schedule: Every hour")
        self.assertEqual(plan["assumptions"][-1], "Data pipeline output is a blueprint for review; no files are written yet.")
        self.assertIn("Which retention period is allowed?", plan["unresolvedQuestions"])
        for question in (
            "Which data sources does the pipeline ingest?",
            "Which transformations and validation rules does the pipeline apply?",
            "Where should the pipeline write processed data?",
            "How often should the pipeline run?",
            "Which data quality, privacy and retention requirements apply?",
            "Which approved requirements must the data pipeline support?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Confirm the data sources, transformations, destinations and schedule.", plan["unresolvedQuestions"])
        self.assertEqual(run_role_task(self.data_task(), "data_engineer")["metadata"]["structuredOutput"], meta["structuredOutput"])

    def test_data_baseline_without_inputs_asks_questions(self):
        data = task(metadata={"agentRole": "Data Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "data_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_data_pipeline(plan)["valid"], plan)
        self.assertEqual(plan["schedule"], "Not decided")
        self.assertEqual(plan["sources"], [])
        self.assertEqual(plan["transformations"], [])
        self.assertEqual(plan["destinations"], [])
        self.assertEqual([f["path"] for f in plan["files"]], ["src/data/pipeline.js"])
        self.assertEqual(plan["tests"], ["Invalid input data is rejected with a clear error."])
        self.assertEqual(plan["assumptions"][0], "No pipeline schedule was named.")
        for question in (
            "Which data sources does the pipeline ingest?",
            "Which transformations and validation rules does the pipeline apply?",
            "Where should the pipeline write processed data?",
            "How often should the pipeline run?",
            "Which data quality, privacy and retention requirements apply?",
            "Which approved requirements must the data pipeline support?",
            "Confirm the data sources, transformations, destinations and schedule.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_data_baseline_defaults_source_type_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Data Engineer"},
            inputs=[
                {"name": "data.sources", "description": "Uploads: Files uploaded by users"},
                {"name": "data.destinations", "description": "Archive bucket: Object storage"},
                {"name": "data.files", "description": "pipelines/main.py: Entry\n../evil.py: Bad path\n/abs.py: Bad path"},
            ],
        )
        plan = run_role_task(data, "data_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_data_pipeline(plan)["valid"], plan)
        self.assertEqual(plan["schedule"], "Not decided")
        self.assertEqual(plan["sources"], [{"name": "Uploads", "type": "Not decided", "purpose": "Files uploaded by users"}])
        self.assertEqual(plan["destinations"][0]["type"], "Not decided")
        self.assertEqual(plan["transformations"], [])
        self.assertEqual([f["path"] for f in plan["files"]], ["pipelines/main.py"])
        self.assertIn("How often should the pipeline run?", plan["unresolvedQuestions"])
        self.assertIn("Which transformations and validation rules does the pipeline apply?", plan["unresolvedQuestions"])

    def test_llm_data_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "data_engineer",
            "mode": "deterministic",
            "summary": "Data pipeline for a shop API.",
            "schedule": "Daily",
            "sources": [{"name": "Orders", "type": "PostgreSQL", "purpose": "Read orders."}],
            "transformations": [],
            "destinations": [],
            "files": [{"path": "src/data/pipeline.js", "purpose": "Pipeline entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Data Engineer"}), "data_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "data-pipeline")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_data_pipeline(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Data Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])

        bad_path = {**payload, "files": [{"path": "src/../secret.js", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "Data Engineer"}),
            "data_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.js", json.dumps(failed))

        invalid = run_role_task(
            task(metadata={"agentRole": "Data Engineer"}),
            "data_engineer",
            gateway=FakeGateway(
                result={
                    "text": json.dumps({**payload, "sources": [{"name": "Orders", "purpose": "Read orders."}]}),
                    "usage": valid_usage(),
                }
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class DevopsRoleTests(unittest.TestCase):
    def devops_task(self, **overrides):
        data = task(
            metadata={"agentRole": "DevOps Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "reliability: Builds must be reproducible"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {
                    "name": "devops.pipelines",
                    "description": "CI: push: Build and test every change\nRelease: tag: Build and publish a release",
                },
                {"name": "devops.environments", "description": "test: Run automated checks\nproduction: Serve users"},
                {"name": "devops.checks", "description": "Unit tests pass.\nContract checks pass."},
                {"name": "devops.tests", "description": "CI pipeline completes on a valid change."},
                {"name": "requirements.unresolved_questions", "description": "Which branch is protected?"},
            ],
        )
        data.update(overrides)
        return data

    def test_devops_baseline_is_valid_and_uses_design_and_devops_inputs(self):
        result = run_role_task(self.devops_task(), "devops_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "devops_engineer")
        self.assertEqual(meta["roleSchema"], "devops-automation")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "devops_automation")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_devops_automation(plan)["valid"], plan)
        self.assertEqual(plan["summary"], "DevOps automation plan with 2 pipelines, 2 environments and 2 checks.")
        self.assertEqual(plan["ciSystem"], "GitHub Actions")
        self.assertEqual(
            [(p["name"], p["trigger"], p["purpose"]) for p in plan["pipelines"]],
            [("CI", "push", "Build and test every change"), ("Release", "tag", "Build and publish a release")],
        )
        self.assertEqual([e["name"] for e in plan["environments"]], ["test", "production"])
        self.assertEqual(plan["checks"], ["Unit tests pass.", "Contract checks pass."])
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["ci/pipeline.js", "ci/pipelines/ci.js", "ci/pipelines/release.js"],
        )
        self.assertEqual(plan["tests"], ["CI pipeline completes on a valid change."])
        self.assertEqual(plan["assumptions"][0], "CI system uses GitHub Actions.")
        self.assertEqual(
            plan["assumptions"][-1],
            "DevOps automation output is a blueprint for review; no files are written or executed yet.",
        )
        self.assertIn("Which branch is protected?", plan["unresolvedQuestions"])
        for question in (
            "Which build, test and release pipelines are needed?",
            "Which environments must the automation target?",
            "Which quality checks and gates must each pipeline run?",
            "Which reliability, security and rollback requirements apply to the automation?",
            "Which approved requirements must the DevOps automation support?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Which pipelines need human approval before production deployment?", plan["unresolvedQuestions"])
        self.assertIn("Confirm the CI system, pipelines, environments and checks.", plan["unresolvedQuestions"])
        self.assertEqual(
            run_role_task(self.devops_task(), "devops_engineer")["metadata"]["structuredOutput"],
            meta["structuredOutput"],
        )

    def test_devops_baseline_without_inputs_asks_questions(self):
        data = task(metadata={"agentRole": "DevOps Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "devops_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_devops_automation(plan)["valid"], plan)
        self.assertEqual(plan["ciSystem"], "GitHub Actions")
        self.assertEqual(plan["pipelines"], [])
        self.assertEqual(plan["environments"], [])
        self.assertEqual(plan["checks"], [])
        self.assertEqual([f["path"] for f in plan["files"]], ["ci/pipeline.js"])
        self.assertEqual(plan["tests"], ["A failed build blocks the release."])
        self.assertEqual(plan["assumptions"][0], "CI system uses GitHub Actions.")
        for question in (
            "Which build, test and release pipelines are needed?",
            "Which environments must the automation target?",
            "Which quality checks and gates must each pipeline run?",
            "Which reliability, security and rollback requirements apply to the automation?",
            "Which approved requirements must the DevOps automation support?",
            "Confirm the CI system, pipelines, environments and checks.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_devops_baseline_uses_explicit_ci_system_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "DevOps Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Python\nFastAPI"},
                {"name": "devops.ci_system", "description": "GitLab CI"},
                {"name": "devops.pipelines", "description": "Deploy: manual: Deploy the service"},
                {"name": "devops.files", "description": "ci/deploy.py: Deploy pipeline\n../evil.py: Bad path\n/abs.py: Bad path"},
            ],
        )
        plan = run_role_task(data, "devops_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_devops_automation(plan)["valid"], plan)
        self.assertEqual(plan["ciSystem"], "GitLab CI")
        self.assertEqual(plan["pipelines"], [{"name": "Deploy", "trigger": "manual", "purpose": "Deploy the service"}])
        self.assertEqual([f["path"] for f in plan["files"]], ["ci/deploy.py"])
        self.assertEqual(
            plan["tests"],
            ["Deploy pipeline completes on a valid change.", "A failed build blocks the release."],
        )
        self.assertEqual(plan["assumptions"][0], "CI system: GitLab CI (confirm tooling policy).")
        self.assertIn("Which environments must the automation target?", plan["unresolvedQuestions"])

    def test_llm_devops_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "devops_engineer",
            "mode": "deterministic",
            "summary": "DevOps automation for a shop API.",
            "ciSystem": "GitHub Actions",
            "pipelines": [{"name": "CI", "trigger": "push", "purpose": "Build and test."}],
            "environments": [],
            "checks": [],
            "files": [{"path": "ci/pipeline.js", "purpose": "Pipeline entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "DevOps Engineer"}), "devops_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "devops-automation")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_devops_automation(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("DevOps Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])
        bad_path = {**payload, "files": [{"path": "ci/../secret.yml", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "DevOps Engineer"}),
            "devops_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.yml", json.dumps(failed))
        invalid = run_role_task(
            task(metadata={"agentRole": "DevOps Engineer"}),
            "devops_engineer",
            gateway=FakeGateway(
                result={"text": json.dumps({**payload, "pipelines": [{"name": "CI"}]}), "usage": valid_usage()}
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class CloudRoleTests(unittest.TestCase):
    def cloud_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Cloud Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "availability: The API stays reachable"},
                {"name": "project.stack", "description": "Python\nFastAPI\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {"name": "cloud.provider", "description": "Local Docker"},
                {
                    "name": "cloud.components",
                    "description": "API: Service: Serve requests\nPostgreSQL: Database: Store project data",
                },
                {"name": "cloud.environments", "description": "test: Run test deployments"},
                {"name": "cloud.steps", "description": "Build image: Build the container\nDeploy: Apply the deployment"},
                {"name": "cloud.tests", "description": "Build image produces a container."},
                {"name": "requirements.unresolved_questions", "description": "Which region is allowed?"},
            ],
        )
        data.update(overrides)
        return data

    def test_cloud_baseline_is_valid_and_uses_design_and_cloud_inputs(self):
        result = run_role_task(self.cloud_task(), "cloud_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "cloud_engineer")
        self.assertEqual(meta["roleSchema"], "cloud-deployment")
        self.assertEqual(result["outputs"][0]["name"], "cloud_deployment")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_cloud_deployment(plan)["valid"], plan)
        self.assertEqual(plan["provider"], "Local Docker")
        self.assertEqual(
            [(c["name"], c["type"], c["purpose"]) for c in plan["components"]],
            [("API", "Service", "Serve requests"), ("PostgreSQL", "Database", "Store project data")],
        )
        self.assertEqual([e["name"] for e in plan["environments"]], ["test"])
        self.assertEqual([s["name"] for s in plan["deploymentSteps"]], ["Build image", "Deploy"])
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["infra/deployment.py", "infra/components/api.py", "infra/components/postgresql.py"],
        )
        self.assertEqual(plan["tests"], ["Build image produces a container."])
        self.assertEqual(plan["assumptions"][0], "Cloud provider: Local Docker (confirm budget and policy).")
        self.assertEqual(
            plan["assumptions"][-1],
            "Cloud deployment output is a blueprint for review; no resources are created yet.",
        )
        self.assertIn("Which region is allowed?", plan["unresolvedQuestions"])
        for question in (
            "Which cloud provider and region are approved, if any?",
            "Which cloud components (compute, database, storage, network) are needed?",
            "Which environments must the deployment support?",
            "Which deployment steps and rollback plan are required?",
            "Which availability, cost and security requirements apply to the cloud deployment?",
            "Which approved requirements must the cloud deployment support?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Which deployment steps need human approval before production?", plan["unresolvedQuestions"])
        self.assertIn(
            "Confirm the cloud provider, components, environments and deployment steps.", plan["unresolvedQuestions"]
        )
        self.assertEqual(
            run_role_task(self.cloud_task(), "cloud_engineer")["metadata"]["structuredOutput"],
            meta["structuredOutput"],
        )

    def test_cloud_baseline_without_inputs_keeps_local_first_defaults(self):
        data = task(metadata={"agentRole": "Cloud Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "cloud_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_cloud_deployment(plan)["valid"], plan)
        self.assertEqual(plan["provider"], "Not decided")
        self.assertEqual(plan["components"], [])
        self.assertEqual(plan["environments"], [])
        self.assertEqual(plan["deploymentSteps"], [])
        self.assertEqual([f["path"] for f in plan["files"]], ["infra/deployment.js"])
        self.assertEqual(plan["tests"], ["Deployment stops when a required secret is missing."])
        self.assertEqual(plan["assumptions"][0], "No cloud provider was named; deployment stays local-first.")
        for question in (
            "Which cloud provider and region are approved, if any?",
            "Which cloud components (compute, database, storage, network) are needed?",
            "Which environments must the deployment support?",
            "Which deployment steps and rollback plan are required?",
            "Which availability, cost and security requirements apply to the cloud deployment?",
            "Which approved requirements must the cloud deployment support?",
            "Confirm the cloud provider, components, environments and deployment steps.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_cloud_baseline_defaults_component_type_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Cloud Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Go"},
                {"name": "cloud.components", "description": "Workers: Background jobs"},
                {"name": "cloud.steps", "description": "Rollback: Restore the last release"},
                {"name": "cloud.files", "description": "infra/main.go: Deployment\n../evil.go: Bad path\n/abs.go: Bad path"},
            ],
        )
        plan = run_role_task(data, "cloud_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_cloud_deployment(plan)["valid"], plan)
        self.assertEqual(plan["components"], [{"name": "Workers", "type": "Not decided", "purpose": "Background jobs"}])
        self.assertEqual([f["path"] for f in plan["files"]], ["infra/main.go"])
        self.assertIn("Which cloud provider and region are approved, if any?", plan["unresolvedQuestions"])

    def test_llm_cloud_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "cloud_engineer",
            "mode": "deterministic",
            "summary": "Cloud deployment for a shop API.",
            "provider": "Not decided",
            "components": [{"name": "API", "type": "Service", "purpose": "Serve requests."}],
            "environments": [],
            "deploymentSteps": [],
            "files": [{"path": "infra/deployment.js", "purpose": "Deployment entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Cloud Engineer"}), "cloud_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "cloud-deployment")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_cloud_deployment(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Cloud Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])
        bad_path = {**payload, "files": [{"path": "infra/../secret.tf", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "Cloud Engineer"}),
            "cloud_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.tf", json.dumps(failed))
        invalid = run_role_task(
            task(metadata={"agentRole": "Cloud Engineer"}),
            "cloud_engineer",
            gateway=FakeGateway(
                result={"text": json.dumps({**payload, "components": [{"name": "API"}]}), "usage": valid_usage()}
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class SecurityRoleTests(unittest.TestCase):
    def security_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Security Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "security: No secrets in logs"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {"name": "security.scope", "description": "Shop API routes"},
                {
                    "name": "security.findings",
                    "description": "Missing token check: high: Require a valid token.\nVerbose error text: low: Return stable error codes.",
                },
                {"name": "security.controls", "description": "Authenticate users and authorize every protected resource."},
                {"name": "security.tests", "description": "Protected routes reject requests without a valid token."},
                {"name": "requirements.unresolved_questions", "description": "Which data is sensitive?"},
            ],
        )
        data.update(overrides)
        return data

    def test_security_baseline_is_valid_and_uses_design_and_security_inputs(self):
        result = run_role_task(self.security_task(), "security_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "security_engineer")
        self.assertEqual(meta["roleSchema"], "security-review")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "security_review")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_security_review(plan)["valid"], plan)
        self.assertEqual(plan["summary"], "Security review plan with 2 findings, 1 controls and 1 tests.")
        self.assertEqual(plan["reviewScope"], "Shop API routes")
        self.assertEqual(
            [(f["title"], f["severity"], f["recommendation"]) for f in plan["findings"]],
            [
                ("Missing token check", "high", "Require a valid token."),
                ("Verbose error text", "low", "Return stable error codes."),
            ],
        )
        self.assertEqual(plan["controls"], ["Authenticate users and authorize every protected resource."])
        self.assertEqual([f["path"] for f in plan["files"]], ["src/security/policy.js", "security/review-checklist.md"])
        self.assertEqual(plan["tests"], ["Protected routes reject requests without a valid token."])
        self.assertEqual(
            plan["assumptions"][-1],
            "Security review output is a blueprint for review; no files are written and no scan runs.",
        )
        self.assertIn("Which data is sensitive?", plan["unresolvedQuestions"])
        for question in (
            "Which application scope and assets should the security review cover?",
            "Which known security findings or risks need review?",
            "Which security, privacy and compliance requirements apply?",
            "Which approved requirements define the security scope?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Which findings need human approval before remediation?", plan["unresolvedQuestions"])
        self.assertIn(
            "Confirm the security findings, severity and recommended controls.", plan["unresolvedQuestions"]
        )
        self.assertEqual(
            run_role_task(self.security_task(), "security_engineer")["metadata"]["structuredOutput"],
            meta["structuredOutput"],
        )

    def test_security_baseline_without_inputs_asks_questions_without_inventing_findings(self):
        data = task(metadata={"agentRole": "Security Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "security_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_security_review(plan)["valid"], plan)
        self.assertEqual(plan["reviewScope"], "Application security review")
        self.assertEqual(plan["findings"], [])
        self.assertEqual(len(plan["controls"]), 5)
        self.assertEqual(plan["controls"][0], "Authenticate users and authorize every protected resource.")
        self.assertEqual([f["path"] for f in plan["files"]], ["src/security/policy.js", "security/review-checklist.md"])
        self.assertEqual(plan["tests"], ["Protected routes reject requests without a valid token."])
        self.assertEqual(
            plan["assumptions"][0],
            "No security findings were supplied; the controls are candidate checks.",
        )
        for question in (
            "Which application scope and assets should the security review cover?",
            "Which known security findings or risks need review?",
            "Which security, privacy and compliance requirements apply?",
            "Which approved requirements define the security scope?",
            "Which findings need human approval before remediation?",
            "Confirm the security findings, severity and recommended controls.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_security_baseline_maps_unknown_severity_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Security Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Python"},
                {"name": "security.findings", "description": "Open route: critical: Add authentication"},
                {"name": "security.files", "description": "security/check.py: Review checks\n../bad.py: Bad path\n/abs.py: Bad path"},
            ],
        )
        plan = run_role_task(data, "security_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_security_review(plan)["valid"], plan)
        self.assertEqual(
            plan["findings"],
            [{"title": "Open route", "severity": "unrated", "recommendation": "Add authentication"}],
        )
        self.assertEqual([f["path"] for f in plan["files"]], ["security/check.py"])
        self.assertEqual(plan["tests"], ["Open route finding has a regression check.", "Protected routes reject requests without a valid token."])

    def test_llm_security_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "security_engineer",
            "mode": "deterministic",
            "summary": "Security review for a shop API.",
            "reviewScope": "Application security review",
            "findings": [{"title": "Missing token check", "severity": "high", "recommendation": "Require a token."}],
            "controls": ["Authenticate users and authorize every protected resource."],
            "files": [{"path": "src/security/policy.js", "purpose": "Security controls."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Security Engineer"}), "security_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "security-review")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_security_review(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Security Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])
        bad_path = {**payload, "files": [{"path": "src/../secret.js", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "Security Engineer"}),
            "security_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.js", json.dumps(failed))
        invalid = run_role_task(
            task(metadata={"agentRole": "Security Engineer"}),
            "security_engineer",
            gateway=FakeGateway(
                result={
                    "text": json.dumps(
                        {**payload, "findings": [{"title": "Risk", "severity": "critical", "recommendation": "Fix."}]}
                    ),
                    "usage": valid_usage(),
                }
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class QaRoleTests(unittest.TestCase):
    def qa_task(self, **overrides):
        data = task(
            metadata={"agentRole": "QA Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "reliability: Tests must be repeatable"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {"name": "qa.scope", "description": "Shop API flows"},
                {
                    "name": "qa.test_cases",
                    "description": "Product list: integration: List products for the catalogue\nOrder create: e2e: Create an order from the cart",
                },
                {"name": "qa.checks", "description": "Unit tests pass.\nContract checks pass."},
                {"name": "qa.tests", "description": "Product list returns products."},
                {"name": "requirements.unresolved_questions", "description": "Which browsers are supported?"},
            ],
        )
        data.update(overrides)
        return data

    def test_qa_baseline_is_valid_and_uses_design_and_qa_inputs(self):
        result = run_role_task(self.qa_task(), "qa_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "qa_engineer")
        self.assertEqual(meta["roleSchema"], "qa-test-plan")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "qa_test_plan")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_qa_test_plan(plan)["valid"], plan)
        self.assertEqual(plan["summary"], "QA test plan with 2 test cases, 2 checks and 1 tests.")
        self.assertEqual(plan["testScope"], "Shop API flows")
        self.assertEqual(
            [(c["name"], c["type"], c["purpose"]) for c in plan["testCases"]],
            [
                ("Product list", "integration", "List products for the catalogue"),
                ("Order create", "e2e", "Create an order from the cart"),
            ],
        )
        self.assertEqual(plan["checks"], ["Unit tests pass.", "Contract checks pass."])
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["tests/qa-plan.md", "tests/cases/product-list.js", "tests/cases/order-create.js"],
        )
        self.assertEqual(plan["tests"], ["Product list returns products."])
        self.assertEqual(plan["assumptions"][-1], "QA output is a blueprint for review; no files are written and no test runs.")
        self.assertIn("Which browsers are supported?", plan["unresolvedQuestions"])
        for question in (
            "Which features and flows must the QA plan cover?",
            "Which functional and integration test cases are required?",
            "Which checks and exit criteria must each test level meet?",
            "Which performance, security and reliability requirements apply to testing?",
            "Which approved requirements must the QA plan verify?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Which test results need human approval before release?", plan["unresolvedQuestions"])
        self.assertIn("Confirm the test scope, test cases, checks and tests.", plan["unresolvedQuestions"])
        self.assertEqual(run_role_task(self.qa_task(), "qa_engineer")["metadata"]["structuredOutput"], meta["structuredOutput"])

    def test_qa_baseline_without_inputs_asks_questions(self):
        data = task(metadata={"agentRole": "QA Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "qa_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_qa_test_plan(plan)["valid"], plan)
        self.assertEqual(plan["testScope"], "Functional and integration testing")
        self.assertEqual(plan["testCases"], [])
        self.assertEqual(plan["checks"], [])
        self.assertEqual([f["path"] for f in plan["files"]], ["tests/qa-plan.md"])
        self.assertEqual(plan["tests"], ["A failed test blocks delivery."])
        self.assertEqual(plan["assumptions"][0], "No test cases were supplied; the test scope is a candidate baseline.")
        for question in (
            "Which features and flows must the QA plan cover?",
            "Which functional and integration test cases are required?",
            "Which checks and exit criteria must each test level meet?",
            "Which performance, security and reliability requirements apply to testing?",
            "Which approved requirements must the QA plan verify?",
            "Which test results need human approval before release?",
            "Confirm the test scope, test cases, checks and tests.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_qa_baseline_defaults_case_type_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "QA Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Python\nFastAPI"},
                {"name": "qa.test_cases", "description": "Smoke: API returns health status"},
                {"name": "qa.files", "description": "tests/smoke.py: Smoke test\n../evil.py: Bad path\n/abs.py: Bad path"},
            ],
        )
        plan = run_role_task(data, "qa_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_qa_test_plan(plan)["valid"], plan)
        self.assertEqual(
            plan["testCases"],
            [{"name": "Smoke", "type": "Not decided", "purpose": "API returns health status"}],
        )
        self.assertEqual([f["path"] for f in plan["files"]], ["tests/smoke.py"])
        self.assertEqual(
            plan["tests"], ["Smoke passes in the test environment.", "A failed test blocks delivery."]
        )

    def test_llm_qa_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "qa_engineer",
            "mode": "deterministic",
            "summary": "QA test plan for a shop API.",
            "testScope": "Functional and integration testing",
            "testCases": [{"name": "Product list", "type": "integration", "purpose": "List products."}],
            "checks": ["Unit tests pass."],
            "files": [{"path": "tests/qa-plan.md", "purpose": "Test plan."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "QA Engineer"}), "qa_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "qa-test-plan")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_qa_test_plan(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("QA Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])
        bad_path = {**payload, "files": [{"path": "tests/../secret.js", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "QA Engineer"}),
            "qa_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.js", json.dumps(failed))
        invalid = run_role_task(
            task(metadata={"agentRole": "QA Engineer"}),
            "qa_engineer",
            gateway=FakeGateway(
                result={"text": json.dumps({**payload, "testCases": [{"name": "Case", "purpose": "P"}]}), "usage": valid_usage()}
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class PerformanceRoleTests(unittest.TestCase):
    def performance_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Performance Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "performance: Product list answers in 300 ms"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {"name": "performance.workload", "description": "Catalogue peak load"},
                {
                    "name": "performance.targets",
                    "description": "Product list: p95 latency: Under 300 ms\nSearch: throughput: 100 requests per second",
                },
                {
                    "name": "performance.scenarios",
                    "description": "Catalogue browse: Many users list products\nCheckout: Users finish an order",
                },
                {"name": "performance.tests", "description": "Product list stays within the agreed targets."},
                {"name": "requirements.unresolved_questions", "description": "Which peak load is expected?"},
            ],
        )
        data.update(overrides)
        return data

    def test_performance_baseline_is_valid_and_uses_design_and_performance_inputs(self):
        result = run_role_task(self.performance_task(), "performance_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "performance_engineer")
        self.assertEqual(meta["roleSchema"], "performance-plan")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "performance_plan")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_performance_plan(plan)["valid"], plan)
        self.assertEqual(plan["summary"], "Performance plan with 2 targets, 2 scenarios and 1 tests.")
        self.assertEqual(plan["workload"], "Catalogue peak load")
        self.assertEqual(
            [(t["name"], t["metric"], t["target"]) for t in plan["targets"]],
            [
                ("Product list", "p95 latency", "Under 300 ms"),
                ("Search", "throughput", "100 requests per second"),
            ],
        )
        self.assertEqual([s["name"] for s in plan["scenarios"]], ["Catalogue browse", "Checkout"])
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["perf/load-test.js", "perf/scenarios/catalogue-browse.js", "perf/scenarios/checkout.js"],
        )
        self.assertEqual(plan["tests"], ["Product list stays within the agreed targets."])
        self.assertEqual(
            plan["assumptions"][-1],
            "Performance output is a blueprint for review; no load test runs and no files are written.",
        )
        self.assertIn("Which peak load is expected?", plan["unresolvedQuestions"])
        for question in (
            "Which latency, throughput and resource targets apply?",
            "Which user flows and load scenarios must be tested?",
            "Which performance, scalability and reliability requirements apply?",
            "Which approved requirements must the performance plan support?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Which performance results need human approval before release?", plan["unresolvedQuestions"])
        self.assertIn("Confirm the workload, targets, scenarios and tests.", plan["unresolvedQuestions"])
        self.assertEqual(
            run_role_task(self.performance_task(), "performance_engineer")["metadata"]["structuredOutput"],
            meta["structuredOutput"],
        )

    def test_performance_baseline_without_inputs_asks_questions(self):
        data = task(metadata={"agentRole": "Performance Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "performance_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_performance_plan(plan)["valid"], plan)
        self.assertEqual(plan["workload"], "Load, latency and resource baseline")
        self.assertEqual(plan["targets"], [])
        self.assertEqual(plan["scenarios"], [])
        self.assertEqual([f["path"] for f in plan["files"]], ["perf/load-test.js"])
        self.assertEqual(plan["tests"], ["Performance results stay within the agreed targets."])
        self.assertEqual(plan["assumptions"][0], "No performance targets were supplied; the targets are candidate checks.")
        for question in (
            "Which latency, throughput and resource targets apply?",
            "Which user flows and load scenarios must be tested?",
            "Which performance, scalability and reliability requirements apply?",
            "Which approved requirements must the performance plan support?",
            "Which performance results need human approval before release?",
            "Confirm the workload, targets, scenarios and tests.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_performance_baseline_defaults_metric_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Performance Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Go"},
                {"name": "performance.targets", "description": "Home page: Fast"},
                {"name": "performance.files", "description": "perf/load.go: Load test\n../evil.go: Bad path\n/abs.go: Bad path"},
            ],
        )
        plan = run_role_task(data, "performance_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_performance_plan(plan)["valid"], plan)
        self.assertEqual(plan["targets"], [{"name": "Home page", "metric": "Not decided", "target": "Fast"}])
        self.assertEqual([f["path"] for f in plan["files"]], ["perf/load.go"])
        self.assertEqual(plan["tests"], ["Performance results stay within the agreed targets."])
        self.assertIn("Which user flows and load scenarios must be tested?", plan["unresolvedQuestions"])

    def test_llm_performance_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "performance_engineer",
            "mode": "deterministic",
            "summary": "Performance plan for a shop API.",
            "workload": "Load, latency and resource baseline",
            "targets": [{"name": "Product list", "metric": "p95 latency", "target": "Under 300 ms"}],
            "scenarios": [{"name": "Catalogue browse", "purpose": "Many users list products."}],
            "files": [{"path": "perf/load-test.js", "purpose": "Load test entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Performance Engineer"}), "performance_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "performance-plan")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_performance_plan(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Performance Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])
        bad_path = {**payload, "files": [{"path": "perf/../secret.js", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "Performance Engineer"}),
            "performance_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.js", json.dumps(failed))
        invalid = run_role_task(
            task(metadata={"agentRole": "Performance Engineer"}),
            "performance_engineer",
            gateway=FakeGateway(
                result={"text": json.dumps({**payload, "targets": [{"name": "T", "metric": "m"}]}), "usage": valid_usage()}
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class CodeReviewRoleTests(unittest.TestCase):
    def review_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Code Reviewer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "maintainability: Modules stay small"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {"name": "code_review.scope", "description": "Shop API modules"},
                {
                    "name": "code_review.findings",
                    "description": "Duplicate validation: medium: Move validation to one helper.\nLong route handler: low: Split the handler into functions.",
                },
                {"name": "code_review.checklist", "description": "Functions have one purpose."},
                {"name": "code_review.tests", "description": "Changed code passes the existing test suite."},
                {"name": "requirements.unresolved_questions", "description": "Which style guide applies?"},
            ],
        )
        data.update(overrides)
        return data

    def test_code_review_baseline_is_valid_and_uses_design_and_review_inputs(self):
        result = run_role_task(self.review_task(), "code_reviewer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "code_reviewer")
        self.assertEqual(meta["roleSchema"], "code-review")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "code_review")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_code_review(plan)["valid"], plan)
        self.assertEqual(plan["summary"], "Code review plan with 2 findings, 1 checklist items and 1 tests.")
        self.assertEqual(plan["reviewScope"], "Shop API modules")
        self.assertEqual(
            [(f["title"], f["severity"], f["recommendation"]) for f in plan["findings"]],
            [
                ("Duplicate validation", "medium", "Move validation to one helper."),
                ("Long route handler", "low", "Split the handler into functions."),
            ],
        )
        self.assertEqual(plan["checklist"], ["Functions have one purpose."])
        self.assertEqual([f["path"] for f in plan["files"]], ["docs/code-review-checklist.md", "src/review/checks.js"])
        self.assertEqual(plan["tests"], ["Changed code passes the existing test suite."])
        self.assertEqual(
            plan["assumptions"][-1],
            "Code review output is a blueprint for review; no files are written and no code runs.",
        )
        self.assertIn("Which style guide applies?", plan["unresolvedQuestions"])
        for question in (
            "Which code modules and changes should the review cover?",
            "Which known correctness or maintainability findings need review?",
            "Which quality, reliability and maintainability requirements apply?",
            "Which approved requirements define the code review scope?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Which findings need human approval before rework?", plan["unresolvedQuestions"])
        self.assertIn("Confirm the review scope, checklist, findings and tests.", plan["unresolvedQuestions"])
        self.assertEqual(
            run_role_task(self.review_task(), "code_reviewer")["metadata"]["structuredOutput"],
            meta["structuredOutput"],
        )

    def test_code_review_baseline_without_inputs_asks_questions_without_inventing_findings(self):
        data = task(metadata={"agentRole": "Code Reviewer"}, inputs=[], constraints=[])
        result = run_role_task(data, "code_reviewer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_code_review(plan)["valid"], plan)
        self.assertEqual(plan["reviewScope"], "Maintainability and correctness review")
        self.assertEqual(plan["findings"], [])
        self.assertEqual(len(plan["checklist"]), 5)
        self.assertEqual(plan["checklist"][0], "Code is modular and keeps clear interfaces.")
        self.assertEqual([f["path"] for f in plan["files"]], ["docs/code-review-checklist.md", "src/review/checks.js"])
        self.assertEqual(plan["tests"], ["Changed code passes the existing test suite."])
        self.assertEqual(plan["assumptions"][0], "No code findings were supplied; the checklist items are candidate checks.")
        for question in (
            "Which code modules and changes should the review cover?",
            "Which known correctness or maintainability findings need review?",
            "Which quality, reliability and maintainability requirements apply?",
            "Which approved requirements define the code review scope?",
            "Which findings need human approval before rework?",
            "Confirm the review scope, checklist, findings and tests.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_code_review_baseline_maps_unknown_severity_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Code Reviewer"},
            inputs=[
                {"name": "project.stack", "description": "Python"},
                {"name": "code_review.findings", "description": "Open route: critical: Add a check"},
                {"name": "code_review.files", "description": "review/checks.py: Review checks\n../bad.py: Bad path\n/abs.py: Bad path"},
            ],
        )
        plan = run_role_task(data, "code_reviewer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_code_review(plan)["valid"], plan)
        self.assertEqual(
            plan["findings"],
            [{"title": "Open route", "severity": "unrated", "recommendation": "Add a check"}],
        )
        self.assertEqual([f["path"] for f in plan["files"]], ["review/checks.py"])
        self.assertEqual(
            plan["tests"],
            ["Open route finding has a regression check.", "Changed code passes the existing test suite."],
        )

    def test_llm_code_review_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "code_reviewer",
            "mode": "deterministic",
            "summary": "Code review for a shop API.",
            "reviewScope": "Maintainability and correctness review",
            "checklist": ["Functions are small and have a single purpose."],
            "findings": [{"title": "Duplicate validation", "severity": "medium", "recommendation": "Use one helper."}],
            "files": [{"path": "docs/code-review-checklist.md", "purpose": "Review checklist."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Code Reviewer"}), "code_reviewer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "code-review")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_code_review(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Code Reviewer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])
        bad_path = {**payload, "files": [{"path": "docs/../secret.md", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "Code Reviewer"}),
            "code_reviewer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.md", json.dumps(failed))
        invalid = run_role_task(
            task(metadata={"agentRole": "Code Reviewer"}),
            "code_reviewer",
            gateway=FakeGateway(
                result={
                    "text": json.dumps(
                        {**payload, "findings": [{"title": "Risk", "severity": "critical", "recommendation": "Fix."}]}
                    ),
                    "usage": valid_usage(),
                }
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class DocumentationRoleTests(unittest.TestCase):
    def documentation_task(self, **overrides):
        data = task(
            metadata={"agentRole": "Documentation Engineer"},
            inputs=[
                {"name": "requirements.summary", "description": "Requirements baseline for a shop API."},
                {"name": "requirements.functional", "description": "must: List products"},
                {"name": "requirements.non_functional", "description": "usability: Setup steps stay short"},
                {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
                {"name": "design.architecture", "description": "Architecture proposal with Application and API components."},
                {"name": "documentation.scope", "description": "Shop API docs"},
                {
                    "name": "documentation.documents",
                    "description": "Setup guide: developer: Start the shop API locally\nShop owner guide: shop owner: Manage products and orders",
                },
                {"name": "documentation.tests", "description": "Setup guide runs on a clean machine."},
                {"name": "requirements.unresolved_questions", "description": "Which audience needs API docs?"},
            ],
        )
        data.update(overrides)
        return data

    def test_documentation_baseline_is_valid_and_uses_design_and_doc_inputs(self):
        result = run_role_task(self.documentation_task(), "documentation_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "documentation_engineer")
        self.assertEqual(meta["roleSchema"], "documentation-plan")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "documentation_plan")
        plan = meta["structuredOutput"]["data"]
        self.assertTrue(validate_documentation_plan(plan)["valid"], plan)
        self.assertEqual(plan["summary"], "Documentation plan with 2 documents, 4 files and 1 checks.")
        self.assertEqual(plan["docScope"], "Shop API docs")
        self.assertEqual(
            [(d["name"], d["audience"], d["purpose"]) for d in plan["documents"]],
            [
                ("Setup guide", "developer", "Start the shop API locally"),
                ("Shop owner guide", "shop owner", "Manage products and orders"),
            ],
        )
        self.assertEqual(
            [f["path"] for f in plan["files"]],
            ["docs/README.md", "docs/user-guide.md", "docs/setup-guide.md", "docs/shop-owner-guide.md"],
        )
        self.assertEqual(plan["tests"], ["Setup guide runs on a clean machine."])
        self.assertEqual(
            plan["assumptions"][-1],
            "Documentation output is a blueprint for review; no files are written yet.",
        )
        self.assertIn("Which audience needs API docs?", plan["unresolvedQuestions"])
        for question in (
            "Which products, APIs and user flows need documentation?",
            "Which documents, audiences and purposes are required?",
            "Which documentation, accessibility and maintenance requirements apply?",
            "Which approved requirements define the documentation scope?",
        ):
            self.assertNotIn(question, plan["unresolvedQuestions"])
        self.assertIn("Which documents need human approval before publishing?", plan["unresolvedQuestions"])
        self.assertIn("Confirm the documentation scope, documents, files and checks.", plan["unresolvedQuestions"])
        self.assertEqual(
            run_role_task(self.documentation_task(), "documentation_engineer")["metadata"]["structuredOutput"],
            meta["structuredOutput"],
        )

    def test_documentation_baseline_without_inputs_asks_questions(self):
        data = task(metadata={"agentRole": "Documentation Engineer"}, inputs=[], constraints=[])
        result = run_role_task(data, "documentation_engineer")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        plan = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_documentation_plan(plan)["valid"], plan)
        self.assertEqual(plan["docScope"], "Technical and user documentation")
        self.assertEqual(plan["documents"], [])
        self.assertEqual([f["path"] for f in plan["files"]], ["docs/README.md", "docs/user-guide.md"])
        self.assertEqual(
            plan["tests"],
            ["A new user can follow the setup guide to a running app.", "Every documented link resolves."],
        )
        self.assertEqual(plan["assumptions"][0], "No documents were supplied; the document list is a candidate baseline.")
        for question in (
            "Which products, APIs and user flows need documentation?",
            "Which documents, audiences and purposes are required?",
            "Which documentation, accessibility and maintenance requirements apply?",
            "Which approved requirements define the documentation scope?",
            "Which documents need human approval before publishing?",
            "Confirm the documentation scope, documents, files and checks.",
        ):
            self.assertIn(question, plan["unresolvedQuestions"])

    def test_documentation_baseline_defaults_audience_and_skips_unsafe_files(self):
        data = task(
            metadata={"agentRole": "Documentation Engineer"},
            inputs=[
                {"name": "project.stack", "description": "Python"},
                {"name": "documentation.documents", "description": "API reference: developer"},
                {
                    "name": "documentation.files",
                    "description": "docs/api.md: API docs\n../evil.md: Bad path\n/abs.md: Bad path",
                },
            ],
        )
        plan = run_role_task(data, "documentation_engineer")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_documentation_plan(plan)["valid"], plan)
        self.assertEqual(
            plan["documents"],
            [{"name": "API reference", "audience": "Not decided", "purpose": "developer"}],
        )
        self.assertEqual([f["path"] for f in plan["files"]], ["docs/api.md"])
        self.assertEqual(
            plan["tests"],
            ["API reference includes its audience, purpose and setup steps.", "Every documented link resolves."],
        )

    def test_llm_documentation_output_is_checked_for_schema_and_safe_paths(self):
        payload = {
            "contractVersion": "1.0",
            "role": "documentation_engineer",
            "mode": "deterministic",
            "summary": "Documentation plan for a shop API.",
            "docScope": "Technical and user documentation",
            "documents": [{"name": "Setup guide", "audience": "developer", "purpose": "Start the app locally."}],
            "files": [{"path": "docs/README.md", "purpose": "Documentation index."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Documentation Engineer"}), "documentation_engineer", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "documentation-plan")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(validate_documentation_plan(meta["structuredOutput"]["data"])["valid"])
        self.assertIn("Documentation Engineer", gateway.calls[0]["prompt"])
        self.assertIn("Build a shop API for small shops.", gateway.calls[0]["prompt"])
        bad_path = {**payload, "files": [{"path": "docs/../secret.md", "purpose": "Bad path."}]}
        failed = run_role_task(
            task(metadata={"agentRole": "Documentation Engineer"}),
            "documentation_engineer",
            gateway=FakeGateway(result={"text": json.dumps(bad_path), "usage": valid_usage()}),
        )
        self.assertEqual(failed["status"], "FAILED")
        self.assertEqual(failed["error"]["code"], "invalid_role_output")
        self.assertNotIn("secret.md", json.dumps(failed))
        invalid = run_role_task(
            task(metadata={"agentRole": "Documentation Engineer"}),
            "documentation_engineer",
            gateway=FakeGateway(
                result={"text": json.dumps({**payload, "documents": [{"name": "Guide", "purpose": "P"}]}), "usage": valid_usage()}
            ),
        )
        self.assertEqual(invalid["status"], "FAILED")
        self.assertEqual(invalid["error"]["code"], "invalid_role_output")


class LlmRoleTests(unittest.TestCase):
    def test_llm_brief_success_sets_mode_and_usage(self):
        gateway = FakeGateway(result={"text": json.dumps(llm_brief()), "usage": valid_usage()})
        policy = {"taskClass": "planning", "allowedProviders": ["bansos"], "maxTokens": 800}
        result = run_role_task(task(), "product_manager", gateway=gateway, policy=policy)
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "llm-gateway")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertEqual(meta["llm"]["provider"], "bansos")
        self.assertEqual(meta["structuredOutput"]["data"]["role"], "product_manager")
        self.assertTrue(validate_product_brief(meta["structuredOutput"]["data"])["valid"])
        call = gateway.calls[0]
        self.assertEqual(call["task_class"], "planning")
        self.assertEqual(call["allowed_providers"], ["bansos"])
        self.assertEqual(call["max_tokens"], 800)
        self.assertIn("Product Manager", call["prompt"])
        self.assertIn("Build a shop API for small shops.", call["prompt"])

    def test_llm_business_analyst_accepts_fenced_json(self):
        baseline = {
            "contractVersion": "1.0",
            "role": "business_analyst",
            "mode": "llm",
            "summary": "One functional requirement.",
            "functionalRequirements": [
                {
                    "id": "FR-01",
                    "title": "List products",
                    "description": "Users can list products.",
                    "priority": "must",
                    "acceptanceCriteria": ["Products are listed."],
                }
            ],
            "nonFunctionalRequirements": [],
            "constraints": [],
            "assumptions": [],
            "unresolvedQuestions": ["Which stack?"],
        }
        gateway = FakeGateway(result={"text": "```json\n" + json.dumps(baseline) + "\n```", "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Business Analyst"}), "business_analyst", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertEqual(result["metadata"]["role"], "business_analyst")
        self.assertEqual(result["metadata"]["mode"], "llm")
        self.assertTrue(validate_requirements_baseline(result["metadata"]["structuredOutput"]["data"])["valid"])

    def test_llm_protocol_fields_are_set_by_runtime(self):
        payload = llm_brief(role="business_analyst", mode="deterministic", contractVersion="9.9")
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(), "product_manager", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertEqual((data["contractVersion"], data["role"], data["mode"]), ("1.0", "product_manager", "llm"))

    def test_invalid_json_or_schema_returns_failed_invalid_role_output(self):
        cases = [
            "This is not JSON.",
            json.dumps(["a", "list"]),
            json.dumps(llm_brief(features=[{"name": "A", "priority": "wish", "value": "V"}])),
            json.dumps(llm_brief(extra="unknown field")),
        ]
        for text in cases:
            gateway = FakeGateway(result={"text": text, "usage": valid_usage()})
            result = run_role_task(task(), "product_manager", gateway=gateway)
            self.assertTrue(validate_agent_result(result)["valid"], result)
            self.assertEqual(result["status"], "FAILED")
            self.assertEqual(result["error"]["code"], "invalid_role_output")
            self.assertEqual(result["outputs"], [])
            dumped = json.dumps(result)
            self.assertNotIn("wish", dumped)
            self.assertNotIn("unknown field", dumped)
            self.assertNotIn("This is not JSON", dumped)
            self.assertEqual(result["metadata"]["llm"]["errorCode"], None)

    def test_gateway_error_returns_safe_failed_result(self):
        error = LlmError("provider_timeout", retryable=True, attempts=2, usage=valid_usage("failed", "provider_timeout"))
        result = run_role_task(task(), "product_manager", gateway=FakeGateway(error=error))
        self.assertTrue(validate_agent_result(result)["valid"], result)
        self.assertEqual(result["status"], "FAILED")
        self.assertEqual(result["error"]["code"], "provider_timeout")
        self.assertEqual(result["metadata"]["llm"]["status"], "failed")

        plain = run_role_task(task(), "product_manager", gateway=FakeGateway(error=LlmError("provider_timeout")))
        self.assertEqual(plain["error"]["code"], "provider_timeout")
        self.assertEqual(plain["metadata"]["llm"]["taskClass"], "planning")

    def test_default_executor_keeps_core_behavior_for_non_role_tasks(self):
        plain = task(metadata={"taskKey": "design"})
        base = run_default_task(plain)
        self.assertTrue(validate_agent_result(base)["valid"])
        self.assertFalse(base["metadata"]["modelCalled"])
        self.assertNotIn("role", base["metadata"])

        gateway = FakeGateway(result={"text": "Answer", "usage": valid_usage()})
        llm = run_default_task(plain, gateway=gateway)
        self.assertEqual(llm["outputs"][0]["name"], "response")
        self.assertTrue(llm["metadata"]["llm"] is not None)

        role = run_default_task(task(), gateway=FakeGateway(result={"text": json.dumps(llm_brief()), "usage": valid_usage()}))
        self.assertEqual(role["metadata"]["role"], "product_manager")
        self.assertEqual(role["metadata"]["executor"], "llm-gateway")


class RoleApiTests(unittest.TestCase):
    def test_app_runs_deterministic_roles_from_task_metadata(self):
        client = TestClient(create_app(CONFIG, TOKEN))
        headers = {"x-internal-token": TOKEN}
        pm = client.post("/internal/agent-runs/execute", json=task(), headers=headers)
        self.assertEqual(pm.status_code, 200)
        body = pm.json()
        self.assertEqual(body["status"], "SUCCEEDED")
        self.assertEqual(body["metadata"]["role"], "product_manager")
        self.assertFalse(body["metadata"]["modelCalled"])
        self.assertTrue(validate_product_brief(body["metadata"]["structuredOutput"]["data"])["valid"])
        self.assertNotIn(TOKEN, pm.text)

        ba = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Business Analyst"}),
            headers=headers,
        )
        self.assertEqual(ba.status_code, 200)
        self.assertEqual(ba.json()["metadata"]["role"], "business_analyst")
        self.assertTrue(validate_requirements_baseline(ba.json()["metadata"]["structuredOutput"]["data"])["valid"])

        sa = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "System Architect"}),
            headers=headers,
        )
        self.assertEqual(sa.status_code, 200)
        self.assertEqual(sa.json()["metadata"]["role"], "system_architect")
        self.assertTrue(validate_architecture_proposal(sa.json()["metadata"]["structuredOutput"]["data"])["valid"])

        da = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Database Architect"}),
            headers=headers,
        )
        self.assertEqual(da.status_code, 200)
        self.assertEqual(da.json()["metadata"]["role"], "database_architect")
        self.assertTrue(validate_database_proposal(da.json()["metadata"]["structuredOutput"]["data"])["valid"])

        fe = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Frontend Engineer"}),
            headers=headers,
        )
        self.assertEqual(fe.status_code, 200)
        self.assertEqual(fe.json()["metadata"]["role"], "frontend_engineer")
        self.assertTrue(validate_frontend_implementation(fe.json()["metadata"]["structuredOutput"]["data"])["valid"])

        be = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Backend Engineer"}),
            headers=headers,
        )
        self.assertEqual(be.status_code, 200)
        self.assertEqual(be.json()["metadata"]["role"], "backend_engineer")
        self.assertTrue(validate_backend_implementation(be.json()["metadata"]["structuredOutput"]["data"])["valid"])

        ai = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "AI Engineer"}),
            headers=headers,
        )
        self.assertEqual(ai.status_code, 200)
        self.assertEqual(ai.json()["metadata"]["role"], "ai_engineer")
        self.assertTrue(validate_ai_integration(ai.json()["metadata"]["structuredOutput"]["data"])["valid"])

        de = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Data Engineer"}),
            headers=headers,
        )
        self.assertEqual(de.status_code, 200)
        self.assertEqual(de.json()["metadata"]["role"], "data_engineer")
        self.assertTrue(validate_data_pipeline(de.json()["metadata"]["structuredOutput"]["data"])["valid"])

        do = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "DevOps Engineer"}),
            headers=headers,
        )
        self.assertEqual(do.status_code, 200)
        self.assertEqual(do.json()["metadata"]["role"], "devops_engineer")
        self.assertTrue(validate_devops_automation(do.json()["metadata"]["structuredOutput"]["data"])["valid"])

        cl = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Cloud Engineer"}),
            headers=headers,
        )
        self.assertEqual(cl.status_code, 200)
        self.assertEqual(cl.json()["metadata"]["role"], "cloud_engineer")
        self.assertTrue(validate_cloud_deployment(cl.json()["metadata"]["structuredOutput"]["data"])["valid"])

        se = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Security Engineer"}),
            headers=headers,
        )
        self.assertEqual(se.status_code, 200)
        self.assertEqual(se.json()["metadata"]["role"], "security_engineer")
        self.assertTrue(validate_security_review(se.json()["metadata"]["structuredOutput"]["data"])["valid"])

        qa = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "QA Engineer"}),
            headers=headers,
        )
        self.assertEqual(qa.status_code, 200)
        self.assertEqual(qa.json()["metadata"]["role"], "qa_engineer")
        self.assertTrue(validate_qa_test_plan(qa.json()["metadata"]["structuredOutput"]["data"])["valid"])

        pe = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Performance Engineer"}),
            headers=headers,
        )
        self.assertEqual(pe.status_code, 200)
        self.assertEqual(pe.json()["metadata"]["role"], "performance_engineer")
        self.assertTrue(validate_performance_plan(pe.json()["metadata"]["structuredOutput"]["data"])["valid"])

        cr = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Code Reviewer"}),
            headers=headers,
        )
        self.assertEqual(cr.status_code, 200)
        self.assertEqual(cr.json()["metadata"]["role"], "code_reviewer")
        self.assertTrue(validate_code_review(cr.json()["metadata"]["structuredOutput"]["data"])["valid"])

        dc = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Documentation Engineer"}),
            headers=headers,
        )
        self.assertEqual(dc.status_code, 200)
        self.assertEqual(dc.json()["metadata"]["role"], "documentation_engineer")
        self.assertTrue(validate_documentation_plan(dc.json()["metadata"]["structuredOutput"]["data"])["valid"])

    def test_app_without_gateway_uses_deterministic_baseline_even_with_llm_enabled_policy(self):
        client = TestClient(create_app(CONFIG, TOKEN))
        envelope = {"task": task(), "modelPolicy": {"taskClass": "planning", "allowedProviders": ["bansos"]}}
        res = client.post(
            "/internal/agent-runs/execute",
            json=envelope,
            headers={"x-internal-token": TOKEN},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["metadata"]["mode"], "deterministic")


if __name__ == "__main__":
    unittest.main()
