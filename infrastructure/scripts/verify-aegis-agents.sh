#!/usr/bin/env bash
# Static checks for SYNTRA AEGIS role agents (AEG-03 to AEG-09) and AEG-10 integration:
# Threat Intelligence, OSINT, Network Monitoring, Log Analysis,
# Anomaly Detection, Vulnerability Analysis, Incident Investigator,
# Digital Forensics Agent, Identity Security Agent, Malware Analysis Agent,
# Risk Assessment Agent, Compliance Agent, Security Director,
# Evidence Verification Agent and Security Reporting Agent.
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/threat-intel-brief.schema.json \
  packages/contracts/schemas/v1/osint-assessment.schema.json \
  packages/contracts/schemas/v1/network-monitoring-report.schema.json \
  packages/contracts/schemas/v1/log-analysis-report.schema.json \
  packages/contracts/schemas/v1/anomaly-detection-report.schema.json \
  packages/contracts/schemas/v1/vulnerability-analysis-report.schema.json \
  packages/contracts/schemas/v1/incident-investigation-report.schema.json \
  packages/contracts/schemas/v1/digital-forensics-report.schema.json \
  packages/contracts/schemas/v1/identity-security-report.schema.json \
  packages/contracts/schemas/v1/malware-analysis-report.schema.json \
  packages/contracts/schemas/v1/risk-assessment-report.schema.json \
  packages/contracts/schemas/v1/compliance-report.schema.json \
  packages/contracts/schemas/v1/security-director-brief.schema.json \
  packages/contracts/schemas/v1/evidence-verification-report.schema.json \
  packages/contracts/schemas/v1/security-report.schema.json \
  services/ai-runtime/app/agents/threat_intelligence_agent.py \
  services/ai-runtime/app/agents/osint_agent.py \
  services/ai-runtime/app/agents/network_monitoring_agent.py \
  services/ai-runtime/app/agents/log_analysis_agent.py \
  services/ai-runtime/app/agents/anomaly_detection_agent.py \
  services/ai-runtime/app/agents/vulnerability_analysis_agent.py \
  services/ai-runtime/app/agents/incident_investigator.py \
  services/ai-runtime/app/agents/digital_forensics_agent.py \
  services/ai-runtime/app/agents/identity_security_agent.py \
  services/ai-runtime/app/agents/malware_analysis_agent.py \
  services/ai-runtime/app/agents/risk_assessment_agent.py \
  services/ai-runtime/app/agents/compliance_agent.py \
  services/ai-runtime/app/agents/security_director.py \
  services/ai-runtime/app/agents/evidence_verification_agent.py \
  services/ai-runtime/app/agents/security_reporting_agent.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/inputs.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_aegis_roles.py \
  apps/api/src/aegis/roster.js \
  apps/api/src/aegis/operations-roster.js \
  apps/api/src/aegis/report.js \
  apps/api/src/aegis/store-report.js \
  apps/api/src/aegis/operations-integration.js \
  apps/api/test/aegis-roster.test.js \
  apps/api/test/aegis-roster-routes.test.js \
  apps/api/test/aegis-integration.test.js \
  tests/integration/aegis-agents.integration.test.js \
  docs/architecture/aegis-orchestration-integration.md \
  docs/decisions/0030-aegis-investigation-orchestration-validation-integration.md \
  docs/architecture/aegis-agents.md \
  docs/architecture/aegis-monitoring-log-agents.md \
  docs/architecture/aegis-detection-vulnerability-agents.md \
  docs/architecture/aegis-incident-forensics-agents.md \
  docs/architecture/aegis-identity-malware-agents.md \
  docs/architecture/aegis-risk-compliance-agents.md \
  docs/architecture/aegis-director-verification-reporting-agents.md \
  docs/decisions/0023-aegis-threat-intelligence-osint-agents.md \
  docs/decisions/0024-aegis-network-monitoring-log-analysis-agents.md \
  docs/decisions/0025-aegis-anomaly-detection-vulnerability-analysis-agents.md \
  docs/decisions/0026-aegis-incident-investigation-digital-forensics-agents.md \
  docs/decisions/0027-aegis-identity-security-malware-analysis-agents.md \
  docs/decisions/0028-aegis-risk-assessment-compliance-agents.md \
  docs/decisions/0029-aegis-security-director-evidence-verification-security-reporting.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

for schema in "threat-intel-brief" "osint-assessment" "network-monitoring-report" "log-analysis-report" "anomaly-detection-report" "vulnerability-analysis-report" "incident-investigation-report" "digital-forensics-report" "identity-security-report" "malware-analysis-report" "risk-assessment-report" "compliance-report" "security-director-brief" "evidence-verification-report" "security-report"; do
  if grep -q "'$schema'" packages/contracts/src/index.js; then
    ok "contract schema registered in JS: $schema"
  else
    bad "contract schema missing in JS: $schema"
  fi
  if grep -q "\"$schema\"" services/ai-runtime/app/contracts.py; then
    ok "contract schema registered in Python: $schema"
  else
    bad "contract schema missing in Python: $schema"
  fi
done

if grep -q '"role": { "const": "threat_intelligence_agent" }' packages/contracts/schemas/v1/threat-intel-brief.schema.json \
  && grep -q '"role": { "const": "osint_agent" }' packages/contracts/schemas/v1/osint-assessment.schema.json \
  && grep -q '"role": { "const": "network_monitoring_agent" }' packages/contracts/schemas/v1/network-monitoring-report.schema.json \
  && grep -q '"role": { "const": "log_analysis_agent" }' packages/contracts/schemas/v1/log-analysis-report.schema.json \
  && grep -q '"role": { "const": "anomaly_detection_agent" }' packages/contracts/schemas/v1/anomaly-detection-report.schema.json \
  && grep -q '"role": { "const": "vulnerability_analysis_agent" }' packages/contracts/schemas/v1/vulnerability-analysis-report.schema.json \
  && grep -q '"role": { "const": "incident_investigator" }' packages/contracts/schemas/v1/incident-investigation-report.schema.json \
  && grep -q '"role": { "const": "digital_forensics_agent" }' packages/contracts/schemas/v1/digital-forensics-report.schema.json \
  && grep -q '"role": { "const": "identity_security_agent" }' packages/contracts/schemas/v1/identity-security-report.schema.json \
  && grep -q '"role": { "const": "malware_analysis_agent" }' packages/contracts/schemas/v1/malware-analysis-report.schema.json \
  && grep -q '"role": { "const": "risk_assessment_agent" }' packages/contracts/schemas/v1/risk-assessment-report.schema.json \
  && grep -q '"role": { "const": "compliance_agent" }' packages/contracts/schemas/v1/compliance-report.schema.json \
  && grep -q '"role": { "const": "security_director" }' packages/contracts/schemas/v1/security-director-brief.schema.json \
  && grep -q '"role": { "const": "evidence_verification_agent" }' packages/contracts/schemas/v1/evidence-verification-report.schema.json \
  && grep -q '"role": { "const": "security_reporting_agent" }' packages/contracts/schemas/v1/security-report.schema.json; then
  ok "AEGIS role schemas pin their role constants"
else
  bad "AEGIS role constant missing in schema"
fi

if grep -q 'threat_intelligence_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'osint_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'network_monitoring_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'log_analysis_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'anomaly_detection_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'vulnerability_analysis_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'incident_investigator' services/ai-runtime/app/agents/roles.py \
  && grep -q 'digital_forensics_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'identity_security_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'malware_analysis_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'risk_assessment_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'compliance_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'security_director' services/ai-runtime/app/agents/roles.py \
  && grep -q 'evidence_verification_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'security_reporting_agent' services/ai-runtime/app/agents/roles.py \
  && grep -q 'AEGIS_ROLE_KEYS' services/ai-runtime/app/agents/roles.py \
  && grep -q 'division == "aegis"' services/ai-runtime/app/agents/roles.py; then
  ok "runtime routes all fifteen AEGIS roles for AEGIS tasks only"
else
  bad "runtime AEGIS role routing missing"
fi

if grep -q 'def build_threat_intel_brief' services/ai-runtime/app/agents/threat_intelligence_agent.py \
  && grep -q 'def build_osint_assessment' services/ai-runtime/app/agents/osint_agent.py \
  && grep -q 'def build_network_monitoring_report' services/ai-runtime/app/agents/network_monitoring_agent.py \
  && grep -q 'def build_log_analysis_report' services/ai-runtime/app/agents/log_analysis_agent.py \
  && grep -q 'def build_anomaly_detection_report' services/ai-runtime/app/agents/anomaly_detection_agent.py \
  && grep -q 'def build_vulnerability_analysis_report' services/ai-runtime/app/agents/vulnerability_analysis_agent.py \
  && grep -q 'def build_incident_investigation_report' services/ai-runtime/app/agents/incident_investigator.py \
  && grep -q 'def build_digital_forensics_report' services/ai-runtime/app/agents/digital_forensics_agent.py \
  && grep -q 'def build_identity_security_report' services/ai-runtime/app/agents/identity_security_agent.py \
  && grep -q 'def build_malware_analysis_report' services/ai-runtime/app/agents/malware_analysis_agent.py \
  && grep -q 'def build_risk_assessment_report' services/ai-runtime/app/agents/risk_assessment_agent.py \
  && grep -q 'def build_compliance_report' services/ai-runtime/app/agents/compliance_agent.py \
  && grep -q 'def build_security_director_brief' services/ai-runtime/app/agents/security_director.py \
  && grep -q 'def build_evidence_verification_report' services/ai-runtime/app/agents/evidence_verification_agent.py \
  && grep -q 'def build_security_reporting_report' services/ai-runtime/app/agents/security_reporting_agent.py \
  && grep -q 'validate_threat_intel_brief' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_osint_assessment' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_network_monitoring_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_log_analysis_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_anomaly_detection_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_vulnerability_analysis_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_incident_investigation_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_digital_forensics_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_identity_security_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_malware_analysis_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_risk_assessment_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_compliance_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_security_director_brief' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_evidence_verification_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_security_report' services/ai-runtime/app/agents/executor.py \
  && grep -q 'invalid_role_output' services/ai-runtime/app/agents/executor.py; then
  ok "deterministic baselines, contract validators and safe invalid_role_output handling present"
else
  bad "AEGIS role baseline or validation wiring missing"
fi

if grep -q 'def aegis_task_context' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'network_telemetry' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'log_entries' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'anomaly_observations' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'vulnerability_assets' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'incident_hypotheses' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'forensics_artifacts' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'identity_events' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'malware_samples' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'risk_risks' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'compliance_controls' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'director_directives' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'verification_checks' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'reporting_findings' services/ai-runtime/app/agents/inputs.py \
  && ! grep -q '"evidence\.' services/ai-runtime/app/agents/inputs.py; then
  ok "AEGIS role context reads an allowlist and has no evidence input names"
else
  bad "AEGIS role context may read evidence inputs"
fi

if grep -rnE 'aegis_evidence|contentBase64|evidence\.content' \
  services/ai-runtime/app/agents/threat_intelligence_agent.py \
  services/ai-runtime/app/agents/osint_agent.py \
  services/ai-runtime/app/agents/network_monitoring_agent.py \
  services/ai-runtime/app/agents/log_analysis_agent.py \
  services/ai-runtime/app/agents/anomaly_detection_agent.py \
  services/ai-runtime/app/agents/vulnerability_analysis_agent.py \
  services/ai-runtime/app/agents/incident_investigator.py \
  services/ai-runtime/app/agents/digital_forensics_agent.py \
  services/ai-runtime/app/agents/identity_security_agent.py \
  services/ai-runtime/app/agents/malware_analysis_agent.py \
  services/ai-runtime/app/agents/risk_assessment_agent.py \
  services/ai-runtime/app/agents/compliance_agent.py \
  services/ai-runtime/app/agents/security_director.py \
  services/ai-runtime/app/agents/evidence_verification_agent.py \
  services/ai-runtime/app/agents/security_reporting_agent.py >/dev/null 2>&1; then
  bad "AEGIS role code references evidence content"
else
  ok "AEGIS role code does not read raw evidence content"
fi

if grep -rnE 'requests|httpx|urllib|socket|child_process|\bfetch\(|bansos\.gratis|/chat/completions' \
  services/ai-runtime/app/agents/threat_intelligence_agent.py \
  services/ai-runtime/app/agents/osint_agent.py \
  services/ai-runtime/app/agents/network_monitoring_agent.py \
  services/ai-runtime/app/agents/log_analysis_agent.py \
  services/ai-runtime/app/agents/anomaly_detection_agent.py \
  services/ai-runtime/app/agents/vulnerability_analysis_agent.py \
  services/ai-runtime/app/agents/incident_investigator.py \
  services/ai-runtime/app/agents/digital_forensics_agent.py \
  services/ai-runtime/app/agents/identity_security_agent.py \
  services/ai-runtime/app/agents/malware_analysis_agent.py \
  services/ai-runtime/app/agents/risk_assessment_agent.py \
  services/ai-runtime/app/agents/compliance_agent.py \
  services/ai-runtime/app/agents/security_director.py \
  services/ai-runtime/app/agents/evidence_verification_agent.py \
  services/ai-runtime/app/agents/security_reporting_agent.py >/dev/null 2>&1; then
  bad "AEGIS role code contains a network, provider endpoint or process call"
else
  ok "AEGIS role code makes no provider, network or process call"
fi

if grep -q "taskClass: 'analysis'" apps/api/src/aegis/roster.js \
  && grep -q 'allowedProviders: Object.freeze(\[\])' apps/api/src/aegis/roster.js \
  && grep -q "network.request" apps/api/src/aegis/roster.js \
  && grep -q "network_monitoring_agent" apps/api/src/aegis/roster.js \
  && grep -q "log_analysis_agent" apps/api/src/aegis/roster.js \
  && grep -q "anomaly_detection_agent" apps/api/src/aegis/roster.js \
  && grep -q "vulnerability_analysis_agent" apps/api/src/aegis/roster.js \
  && grep -q "incident_investigator" apps/api/src/aegis/roster.js \
  && grep -q "digital_forensics_agent" apps/api/src/aegis/roster.js \
  && grep -q "identity_security_agent" apps/api/src/aegis/roster.js \
  && grep -q "malware_analysis_agent" apps/api/src/aegis/roster.js \
  && grep -q "risk_assessment_agent" apps/api/src/aegis/roster.js \
  && grep -q "compliance_agent" apps/api/src/aegis/roster.js \
  && grep -q "security_director" apps/api/src/aegis/roster.js \
  && grep -q "evidence_verification_agent" apps/api/src/aegis/roster.js \
  && grep -q "security_reporting_agent" apps/api/src/aegis/roster.js \
  && grep -q "division: 'aegis'" apps/api/src/aegis/operations-roster.js \
  && grep -q 'AEGIS_ROSTER' apps/api/src/aegis/operations-roster.js; then
  ok "AEGIS roster definitions use analysis policy, empty providers, denied network and aegis division"
else
  bad "AEGIS roster definitions incomplete"
fi

if grep -q 'requireRoster' apps/api/src/aegis/context.js \
  && grep -q "agents.manage" apps/api/src/aegis/context.js \
  && grep -q "investigations.manage" apps/api/src/aegis/context.js \
  && grep -q 'aegis.roster_install' apps/api/src/aegis/operations-roster.js; then
  ok "AEGIS roster install needs agent and investigation management in the AEGIS division"
else
  bad "AEGIS roster permission wiring missing"
fi

if grep -q 'createRosterRouter as createAegisRosterRouter' apps/api/src/app.js \
  && grep -q '/api/workspaces/:workspaceId/aegis/roster' apps/api/src/app.js \
  && grep -q 'agentStore,' apps/api/src/server.js \
  && grep -q 'createRosterOperations' apps/api/src/aegis/service.js; then
  ok "app, server and investigation service wire the AEGIS roster module"
else
  bad "AEGIS roster wiring missing"
fi

if grep -q 'metadata: { roles, created: createdSlugs, existing: existingSlugs }' apps/api/src/aegis/operations-roster.js \
  && ! grep -qE 'metadata:.*\b(evidence|content|filename|source|objective|finding|indicator|telemetry|event|asset|weakness|anomaly|hypothesis|artifact|sample)\b' apps/api/src/aegis/operations-roster.js; then
  ok "AEGIS roster audit metadata carries role slugs only"
else
  bad "AEGIS roster audit metadata may include content"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/aegis >/dev/null 2>&1; then
  bad "AEGIS code binds to 0.0.0.0"
else
  ok "no 0.0.0.0 bind in aegis code"
fi

if grep -q 'orchestrateInvestigation' apps/api/src/aegis/operations-integration.js \
  && grep -q 'getInvestigationReport' apps/api/src/aegis/operations-integration.js \
  && grep -q 'AEGIS_INVESTIGATION_PLAN' apps/api/src/workflows/planner.js \
  && grep -q 'investigation.orchestrate' apps/api/src/aegis/operations-integration.js \
  && grep -q "'/:investigationId/orchestration'" apps/api/src/aegis/routes.js \
  && grep -q "'/:investigationId/report'" apps/api/src/aegis/routes.js; then
  ok "AEG-10 orchestration and report endpoints are wired"
else
  bad "AEG-10 orchestration or report wiring missing"
fi

if grep -q 'evaluateAegisGate' apps/api/src/workflows/engine-store.js \
  && grep -q 'loadAegisGate' apps/api/src/workflows/engine-store.js \
  && grep -q 'loadAegisInvestigationMetadata' apps/api/src/workflows/engine-store.js \
  && grep -q 'investigationContext' apps/api/src/workflows/engine-store.js \
  && grep -q 'addInvestigationContext' apps/api/src/workflows/task-builder.js \
  && grep -q 'investigation.name' apps/api/src/workflows/task-builder.js \
  && grep -q 'loadAegisInvestigationMetadata' apps/api/src/workflows/aegis-gate.js; then
  ok "AEG-10 dispatch-time gate and bounded task metadata are wired"
else
  bad "AEG-10 dispatch gate or task metadata wiring missing"
fi

if grep -q 'EVIDENCE_METADATA_COLUMNS' apps/api/src/aegis/store-report.js \
  && ! grep -q 'sha256, size_bytes, content' apps/api/src/aegis/store-report.js \
  && grep -q 'structuredOutput' apps/api/src/aegis/report.js \
  && grep -q 'disclaimers' apps/api/src/aegis/report.js \
  && grep -q 'No evidence content was parsed' apps/api/src/aegis/report.js; then
  ok "AEG-10 report reads metadata and structured role output only"
else
  bad "AEG-10 report boundary incomplete"
fi

if grep -q "investigationId" apps/api/src/commands/validation.js \
  && grep -q 'investigationId' apps/api/src/commands/store-plan-workflow.js \
  && grep -q 'investigationId' apps/api/src/commands/store-plan.js \
  && grep -q 'investigation_not_active' apps/api/src/commands/context.js; then
  ok "AEG-10 Command Center handoff investigation linking is wired"
else
  bad "AEG-10 Command Center handoff linking missing"
fi

if grep -rnE 'requests|httpx|urllib|socket|child_process|\bfetch\(|bansos\.gratis|/chat/completions' \
  apps/api/src/aegis/report.js apps/api/src/aegis/store-report.js apps/api/src/aegis/operations-integration.js >/dev/null 2>&1; then
  bad "AEG-10 code contains a network, provider endpoint or process call"
else
  ok "AEG-10 code makes no provider, network or process call"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-aegis-agents: FAILED"
  exit 1
fi
echo "verify-aegis-agents: PASSED"
