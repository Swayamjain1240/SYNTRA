// Small dependency-free JSON Schema subset validator for SYNTRA contracts.
// It supports the keywords used by the versioned schemas in ../schemas.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function isType(value, type) {
  switch (type) {
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return Number.isInteger(value);
    case 'null':
      return value === null;
    default:
      return true;
  }
}

function add(errors, path, rule, message) {
  errors.push({ path, rule, message });
}

function validateNode(schema, value, path, errors) {
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => isType(value, type))) {
      add(errors, path, 'type', `must be ${types.join(' or ')}`);
      return;
    }
  }

  if ('const' in schema && value !== schema.const) {
    add(errors, path, 'const', `must equal ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    add(errors, path, 'enum', `must be one of: ${schema.enum.join(', ')}`);
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      add(errors, path, 'minLength', `must have length >= ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      add(errors, path, 'maxLength', `must have length <= ${schema.maxLength}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      add(errors, path, 'pattern', 'has an invalid format');
    }
    if (schema.format === 'uuid' && !UUID_RE.test(value)) {
      add(errors, path, 'format', 'must be a UUID');
    }
    if (schema.format === 'date-time' && (!DATE_TIME_RE.test(value) || Number.isNaN(Date.parse(value)))) {
      add(errors, path, 'format', 'must be a date-time');
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      add(errors, path, 'minimum', `must be >= ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      add(errors, path, 'maximum', `must be <= ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      add(errors, path, 'minItems', `must have at least ${schema.minItems} items`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      add(errors, path, 'maxItems', `must have at most ${schema.maxItems} items`);
    }
    if (schema.uniqueItems) {
      const seen = new Set();
      value.forEach((item, index) => {
        const key = JSON.stringify(item);
        if (seen.has(key)) add(errors, `${path}[${index}]`, 'uniqueItems', 'must not contain duplicates');
        seen.add(key);
      });
    }
    if (schema.items) {
      value.forEach((item, index) => validateNode(schema.items, item, `${path}[${index}]`, errors));
    }
  }

  if (isType(value, 'object')) {
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        add(errors, `${path}.${key}`, 'required', 'is required');
      }
    }
    for (const [key, child] of Object.entries(value)) {
      const childSchema = schema.properties && schema.properties[key];
      if (childSchema) {
        validateNode(childSchema, child, `${path}.${key}`, errors);
      } else if (schema.additionalProperties === false) {
        add(errors, `${path}.${key}`, 'additionalProperties', 'is not allowed');
      }
    }
  }
}

export function validateAgainstSchema(schema, data) {
  const errors = [];
  validateNode(schema, data, '$', errors);
  return { valid: errors.length === 0, errors };
}
