// Versioned agent contracts (v1.0) shared by the API, runtime and divisions.
// Schemas are plain JSON files; validation uses a small local subset validator.

import { readFileSync } from 'node:fs';
import { validateAgainstSchema } from './validate.js';

export const CONTRACT_VERSION = '1.0';
export const SUPPORTED_CONTRACT_VERSIONS = Object.freeze(['1.0']);

function loadSchema(file) {
  return JSON.parse(readFileSync(new URL(`../schemas/v1/${file}`, import.meta.url), 'utf8'));
}

export const SCHEMAS = Object.freeze({
  'agent-task': loadSchema('agent-task.schema.json'),
  'agent-result': loadSchema('agent-result.schema.json'),
  'agent-permission-profile': loadSchema('agent-permission-profile.schema.json'),
  'product-brief': loadSchema('product-brief.schema.json'),
  'requirements-baseline': loadSchema('requirements-baseline.schema.json'),
  'architecture-proposal': loadSchema('architecture-proposal.schema.json'),
  'database-proposal': loadSchema('database-proposal.schema.json'),
  'frontend-implementation': loadSchema('frontend-implementation.schema.json'),
  'backend-implementation': loadSchema('backend-implementation.schema.json'),
  'ai-integration': loadSchema('ai-integration.schema.json'),
  'data-pipeline': loadSchema('data-pipeline.schema.json'),
  'devops-automation': loadSchema('devops-automation.schema.json'),
  'cloud-deployment': loadSchema('cloud-deployment.schema.json'),
  'security-review': loadSchema('security-review.schema.json'),
  'qa-test-plan': loadSchema('qa-test-plan.schema.json'),
  'performance-plan': loadSchema('performance-plan.schema.json'),
  'code-review': loadSchema('code-review.schema.json'),
  'documentation-plan': loadSchema('documentation-plan.schema.json'),
  'coordination-brief': loadSchema('coordination-brief.schema.json'),
  'project-plan': loadSchema('project-plan.schema.json'),
  'release-plan': loadSchema('release-plan.schema.json'),
  'threat-intel-brief': loadSchema('threat-intel-brief.schema.json'),
  'osint-assessment': loadSchema('osint-assessment.schema.json'),
  'network-monitoring-report': loadSchema('network-monitoring-report.schema.json'),
  'log-analysis-report': loadSchema('log-analysis-report.schema.json'),
  'anomaly-detection-report': loadSchema('anomaly-detection-report.schema.json'),
  'vulnerability-analysis-report': loadSchema('vulnerability-analysis-report.schema.json'),
  'incident-investigation-report': loadSchema('incident-investigation-report.schema.json'),
  'digital-forensics-report': loadSchema('digital-forensics-report.schema.json'),
  'identity-security-report': loadSchema('identity-security-report.schema.json'),
  'malware-analysis-report': loadSchema('malware-analysis-report.schema.json'),
  'risk-assessment-report': loadSchema('risk-assessment-report.schema.json'),
  'compliance-report': loadSchema('compliance-report.schema.json'),
  'security-director-brief': loadSchema('security-director-brief.schema.json'),
  'evidence-verification-report': loadSchema('evidence-verification-report.schema.json'),
  'security-report': loadSchema('security-report.schema.json'),
});

export class ContractValidationError extends Error {
  constructor(contract, errors) {
    super(`Invalid ${contract} contract`);
    this.contract = contract;
    this.errors = errors;
  }
}

export function listContracts() {
  return Object.keys(SCHEMAS);
}

export function isSupportedContractVersion(value) {
  return typeof value === 'string' && SUPPORTED_CONTRACT_VERSIONS.includes(value);
}

export function validateSchema(schemaId, data) {
  const schema = SCHEMAS[schemaId];
  if (!schema) {
    return {
      valid: false,
      errors: [{ path: '$', rule: 'unknown_schema', message: 'unknown contract schema' }],
    };
  }
  return validateAgainstSchema(schema, data);
}

export function validateAgentTask(data) {
  return validateSchema('agent-task', data);
}

export function validateAgentResult(data) {
  const result = validateSchema('agent-result', data);
  if (
    result.valid &&
    (data.status === 'FAILED' || data.status === 'TIMED_OUT') &&
    !data.error
  ) {
    return {
      valid: false,
      errors: [{ path: '$.error', rule: 'required', message: 'error is required for FAILED or TIMED_OUT' }],
    };
  }
  return result;
}

export function validateProductBrief(data) {
  return validateSchema('product-brief', data);
}

export function validateRequirementsBaseline(data) {
  return validateSchema('requirements-baseline', data);
}

export function validateArchitectureProposal(data) {
  return validateSchema('architecture-proposal', data);
}

export function validateDatabaseProposal(data) {
  return validateSchema('database-proposal', data);
}

function safePathErrors(data, fields) {
  const errors = [];
  for (const [field, key] of fields) {
    const items = Array.isArray(data[field]) ? data[field] : [];
    items.forEach((item, index) => {
      const value = item && typeof item === 'object' ? item[key] : null;
      if (typeof value === 'string' && value.split('/').includes('..')) {
        errors.push({
          path: `$.${field}[${index}].${key}`,
          rule: 'safe_path',
          message: 'must not contain parent directory segments',
        });
      }
    });
  }
  return errors;
}

export function validateFrontendImplementation(data) {
  const result = validateSchema('frontend-implementation', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path'], ['components', 'file']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateBackendImplementation(data) {
  const result = validateSchema('backend-implementation', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path'], ['modules', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateAiIntegration(data) {
  const result = validateSchema('ai-integration', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateDataPipeline(data) {
  const result = validateSchema('data-pipeline', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateDevopsAutomation(data) {
  const result = validateSchema('devops-automation', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateCloudDeployment(data) {
  const result = validateSchema('cloud-deployment', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateSecurityReview(data) {
  const result = validateSchema('security-review', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateQaTestPlan(data) {
  const result = validateSchema('qa-test-plan', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validatePerformancePlan(data) {
  const result = validateSchema('performance-plan', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateCodeReview(data) {
  const result = validateSchema('code-review', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateDocumentationPlan(data) {
  const result = validateSchema('documentation-plan', data);
  if (!result.valid) return result;
  const errors = safePathErrors(data, [['files', 'path']]);
  return errors.length > 0 ? { valid: false, errors } : result;
}

export function validateCoordinationBrief(data) {
  return validateSchema('coordination-brief', data);
}

export function validateProjectPlan(data) {
  return validateSchema('project-plan', data);
}

export function validateReleasePlan(data) {
  return validateSchema('release-plan', data);
}

export function validateThreatIntelBrief(data) {
  return validateSchema('threat-intel-brief', data);
}

export function validateOsintAssessment(data) {
  return validateSchema('osint-assessment', data);
}

export function validateNetworkMonitoringReport(data) {
  return validateSchema('network-monitoring-report', data);
}

export function validateLogAnalysisReport(data) {
  return validateSchema('log-analysis-report', data);
}

export function validateAnomalyDetectionReport(data) {
  return validateSchema('anomaly-detection-report', data);
}

export function validateVulnerabilityAnalysisReport(data) {
  return validateSchema('vulnerability-analysis-report', data);
}

export function validateIncidentInvestigationReport(data) {
  return validateSchema('incident-investigation-report', data);
}

export function validateDigitalForensicsReport(data) {
  return validateSchema('digital-forensics-report', data);
}

export function validateIdentitySecurityReport(data) {
  return validateSchema('identity-security-report', data);
}

export function validateMalwareAnalysisReport(data) {
  return validateSchema('malware-analysis-report', data);
}

export function validateRiskAssessmentReport(data) {
  return validateSchema('risk-assessment-report', data);
}

export function validateComplianceReport(data) {
  return validateSchema('compliance-report', data);
}

export function validateSecurityDirectorBrief(data) {
  return validateSchema('security-director-brief', data);
}

export function validateEvidenceVerificationReport(data) {
  return validateSchema('evidence-verification-report', data);
}

export function validateSecurityReport(data) {
  return validateSchema('security-report', data);
}

export function validatePermissionProfile(data) {
  const result = validateSchema('agent-permission-profile', data);
  if (result.valid) {
    const allow = data.toolPermissions.allow;
    const deny = data.toolPermissions.deny;
    const overlap = allow.filter((tool) => deny.includes(tool));
    if (overlap.length > 0) {
      return {
        valid: false,
        errors: [
          {
            path: '$.toolPermissions',
            rule: 'disjoint',
            message: 'allow and deny tool lists must not overlap',
          },
        ],
      };
    }
  }
  return result;
}

function assertValid(contract, result) {
  if (!result.valid) throw new ContractValidationError(contract, result.errors);
  return true;
}

export function assertValidAgentTask(data) {
  return assertValid('agent-task', validateAgentTask(data));
}

export function assertValidAgentResult(data) {
  return assertValid('agent-result', validateAgentResult(data));
}

export function assertValidPermissionProfile(data) {
  return assertValid('agent-permission-profile', validatePermissionProfile(data));
}
