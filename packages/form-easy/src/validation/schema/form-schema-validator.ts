import type {
  DataType,
  FieldCategory,
  FormField,
  FormFieldDefinition,
  FormFieldReference,
  FormRecordKeyDefinition,
  LabelPosition
} from '../../types';
import {
  isFormFieldReference,
  resolveFormFieldNode,
  type FormFieldDefinitions
} from '../../form-field-definition-resolver';
import { parseComponentDataExpression } from '../../component-data-expression';
import {
  isRelativeFieldReference,
  parseRelativeFieldReference
} from '../../field-reference';
import { SchemaValidationContext } from './schema-validation-context';
import { validateDefaultValue } from './schema-default-value-validator';
import { validateLocalFieldReferences } from './schema-reference-validator';
import {
  validateBindings,
  validateEventSubscriptions,
  validateFieldConfigurationConflicts
} from './schema-relation-validator';
import { validateSchemaRules } from './schema-rule-validator';
import type { FormSchemaValidationResult } from './schema-validation-types';
import {
  validateFieldAffixes,
  validateTallFieldControlAffixes
} from '../../field-affix';
import {
  enterSchemaNode,
  hasOwn,
  indexPath,
  isPlainRecord,
  propertyPath,
  validateForbiddenProperties,
  validateOptionalType,
  validateRequiredIdentifier,
  validateRequiredNonEmptyString,
  validateUnknownProperties
} from './schema-validation-utils';

/** schema 根对象允许配置的属性。 */
const formSchemaProperties = new Set([
  'key',
  'name',
  'labelPosition',
  'definitions',
  'fields'
]);
/** 字段对象允许配置的全部属性。 */
const formFieldProperties = new Set([
  'key',
  'name',
  'category',
  'style',
  'required',
  'optional',
  'omitNull',
  'omitWhenHidden',
  'rules',
  'defaultValue',
  'hint',
  'hints',
  'affixes',
  'dataType',
  'component',
  'element',
  'fields',
  'kvDef',
  'componentProperties',
  'componentData',
  'componentDataKey',
  'eventSubscriptions',
  'binds'
]);
/** 字段定义引用允许配置的属性。 */
const formFieldReferenceProperties = new Set([
  '$ref',
  'style',
  'key',
  'name',
  'required',
  'optional',
  'omitNull',
  'omitWhenHidden',
  'rules',
  'defaultValue',
  'hint',
  'hints',
  'affixes',
  'componentProperties',
  'componentData',
  'componentDataKey',
  'eventSubscriptions',
  'binds'
]);
/** 字段 style 对象允许配置的属性。 */
const fieldStyleProperties = new Set(['layout']);
/** 支持的字段分类。 */
const fieldCategories = new Set<FieldCategory>([
  'basic',
  'array',
  'object',
  'record'
]);
/** 支持的基础字段数据类型。 */
const dataTypes = new Set<DataType>(['string', 'number', 'boolean', 'date', 'datetime', 'time']);
/** 支持的标签位置。 */
const labelPositions = new Set<LabelPosition>(['left', 'top', 'right']);
/** 仅基础字段允许出现的属性。 */
const basicOnlyProperties = [
  'dataType',
  'component',
  'componentProperties',
  'componentData',
  'componentDataKey'
] as const;
/** record 字段的 kvDef 对象允许配置的属性。 */
const recordKeyValueDefinitionProperties = new Set(['key', 'value']);
/** record 动态 key 定义允许配置的属性。 */
const recordKeyDefinitionProperties = new Set([
  'name',
  'hint',
  'hints',
  'rules',
  'defaultValue',
  'component',
  'componentProperties',
  'componentData',
  'componentDataKey'
]);

/**
 * 深度校验未知输入是否为合法的 form-easy 表单 schema。
 *
 * 方法不会修改传入对象，也不会抛出普通配置错误；全部问题通过结构化结果返回。
 */
export function validateFormSchema(schema: unknown): FormSchemaValidationResult {
  const context = new SchemaValidationContext();
  validateSchemaRoot(schema, '$', context);
  const errors = context.issues.filter(issue => issue.level === 'error');
  const warnings = context.issues.filter(issue => issue.level === 'warning');
  return {
    valid: errors.length === 0,
    issues: context.issues,
    errors,
    warnings
  };
}

/** 校验表单根对象及其顶层字段。 */
function validateSchemaRoot(
  schema: unknown,
  path: string,
  context: SchemaValidationContext
): void {
  if (!isPlainRecord(schema)) {
    context.addError('invalid-type', path, '表单 schema 必须是普通对象。');
    return;
  }
  if (!enterSchemaNode(schema, path, context)) return;

  validateUnknownProperties(schema, formSchemaProperties, path, context);
  validateRequiredIdentifier(schema, 'key', path, '表单 key', context);
  // 表单名称选填，允许空串（为空时不渲染标题）；但出现时必须是字符串，与 FormSchema.name 的类型一致。
  if (hasOwn(schema, 'name') && typeof schema.name !== 'string') {
    context.addError('invalid-type', propertyPath(path, 'name'), '表单名称必须是字符串。');
  }
  if (hasOwn(schema, 'labelPosition') && !labelPositions.has(schema.labelPosition as LabelPosition)) {
    context.addError(
      'invalid-value',
      propertyPath(path, 'labelPosition'),
      'labelPosition 必须是 left、top 或 right。'
    );
  }

  const definitions = readAndValidateDefinitions(schema, path, context);

  if (!hasOwn(schema, 'fields')) {
    context.addError('missing-property', propertyPath(path, 'fields'), '表单缺少必需的 fields 字段列表。');
  } else if (!Array.isArray(schema.fields)) {
    context.addError('invalid-type', propertyPath(path, 'fields'), '表单 fields 必须是数组。');
  } else {
    validateFieldList(
      schema.fields,
      propertyPath(path, 'fields'),
      definitions,
      context
    );
    if (typeof schema.key === 'string' && schema.key.trim()) {
      validateLocalFieldReferences(
        schema.key,
        schema.fields,
        propertyPath(path, 'fields'),
        context,
        definitions
      );
    }
  }
  context.activeSchemaNodes.delete(schema);
}

/** 读取并校验 schema definitions 中的全部可复用字段模板。 */
function readAndValidateDefinitions(
  schema: Record<string, unknown>,
  path: string,
  context: SchemaValidationContext
): FormFieldDefinitions {
  if (!hasOwn(schema, 'definitions')) return {};
  const definitionsPath = propertyPath(path, 'definitions');
  if (!isPlainRecord(schema.definitions)) {
    context.addError(
      'invalid-type',
      definitionsPath,
      '表单 definitions 必须是普通对象。'
    );
    return {};
  }
  const definitions = schema.definitions as Record<string, FormFieldDefinition>;
  Object.entries(definitions).forEach(([name, definition]) => {
    const definitionPath = propertyPath(definitionsPath, name);
    if (!name.trim()) {
      context.addError(
        'invalid-value',
        definitionPath,
        '字段定义名称不能为空。'
      );
    }
    validateField(definition, definitionPath, false, definitions, context);
  });
  return definitions;
}

/** 校验同一层级的字段列表及字段 key 唯一性。 */
function validateFieldList(
  fields: unknown[],
  path: string,
  definitions: FormFieldDefinitions,
  context: SchemaValidationContext
): void {
  const keyIndexes = new Map<string, number>();
  fields.forEach((field, index) => {
    const fieldPath = indexPath(path, index);
    if (isPlainRecord(field) && typeof field.key === 'string' && field.key.trim()) {
      const previousIndex = keyIndexes.get(field.key);
      if (previousIndex !== undefined) {
        context.addError(
          'duplicate-field-key',
          propertyPath(fieldPath, 'key'),
          `字段 key“${field.key}”与 ${indexPath(path, previousIndex)} 重复。`
        );
      } else {
        keyIndexes.set(field.key, index);
      }
    }
    validateField(field, fieldPath, true, definitions, context);
  });
}

/** 校验一个普通字段或数组元素定义。 */
function validateField(
  value: unknown,
  path: string,
  requiresIdentity: boolean,
  definitions: FormFieldDefinitions,
  context: SchemaValidationContext,
  allowAffixes = true
): void {
  if (!isPlainRecord(value)) {
    context.addError('invalid-type', path, '字段配置必须是普通对象。');
    return;
  }
  if (isFormFieldReference(value)) {
    validateFieldReference(
      value,
      path,
      requiresIdentity,
      definitions,
      context,
      allowAffixes
    );
    return;
  }
  if (!enterSchemaNode(value, path, context)) return;

  validateUnknownProperties(value, formFieldProperties, path, context);
  validateFieldIdentity(value, path, requiresIdentity, context);
  validateOutputOmissionScope(value, path, requiresIdentity, context);
  validateOptionalPropertyTypes(value, path, context);
  validateFieldAffixScope(value, path, allowAffixes, context);
  validateFieldConfigurationConflicts(value, path, context);

  const category = value.category;
  if (!hasOwn(value, 'category')) {
    context.addError('missing-property', propertyPath(path, 'category'), '字段缺少必需的 category。');
  } else if (!fieldCategories.has(category as FieldCategory)) {
    context.addError(
      'invalid-value',
      propertyPath(path, 'category'),
      '字段 category 必须是 basic、array、object 或 record。'
    );
  } else {
    const field = value as unknown as FormField;
    validateFieldStyle(value, field.category, path, context);
    validateSchemaRules(field, value.rules, propertyPath(path, 'rules'), context);
    validateFieldCategoryConfiguration(
      field,
      value,
      path,
      definitions,
      context
    );
    if (hasOwn(value, 'defaultValue')) {
      validateDefaultValue(
        field,
        value.defaultValue,
        propertyPath(path, 'defaultValue'),
        context,
        definitions
      );
    }
  }

  validateBindings(value.binds, propertyPath(path, 'binds'), context);
  validateEventSubscriptions(
    value.eventSubscriptions,
    propertyPath(path, 'eventSubscriptions'),
    context
  );
  context.activeSchemaNodes.delete(value);
}

/** 校验一个字段定义引用及其允许覆盖的实例属性。 */
function validateFieldReference(
  reference: FormFieldReference,
  path: string,
  requiresIdentity: boolean,
  definitions: FormFieldDefinitions,
  context: SchemaValidationContext,
  allowAffixes = true
): void {
  const rawReference = reference as unknown as Record<string, unknown>;
  validateUnknownProperties(
    rawReference,
    formFieldReferenceProperties,
    path,
    context
  );
  validateRequiredNonEmptyString(
    rawReference,
    '$ref',
    path,
    '字段定义引用 $ref',
    context
  );
  validateFieldIdentity(rawReference, path, requiresIdentity, context);
  validateOutputOmissionScope(rawReference, path, requiresIdentity, context);
  validateOptionalPropertyTypes(rawReference, path, context);
  validateFieldAffixScope(rawReference, path, allowAffixes, context);
  validateFieldConfigurationConflicts(rawReference, path, context);
  validateBindings(reference.binds, propertyPath(path, 'binds'), context);
  validateEventSubscriptions(
    reference.eventSubscriptions,
    propertyPath(path, 'eventSubscriptions'),
    context
  );

  if (typeof reference.$ref !== 'string' || !reference.$ref.trim()) return;
  const field = resolveFormFieldNode(reference, definitions);
  if (!field) {
    context.addError(
      'unknown-field-definition',
      propertyPath(path, '$ref'),
      `未找到字段定义“${reference.$ref}”。`
    );
    return;
  }
  validateFieldStyle(rawReference, field.category, path, context);
  if (field.category !== 'basic') {
    validateForbiddenProperties(
      rawReference,
      basicOnlyProperties,
      path,
      `${field.category} 字段引用`,
      context
    );
  }
  if (hasOwn(rawReference, 'affixes')) {
    validateTallFieldControlAffixes(
      field.category,
      rawReference.affixes,
      propertyPath(path, 'affixes')
    ).forEach(issue => {
      context.addError(issue.code, issue.path, issue.message);
    });
  }
  if (Object.prototype.hasOwnProperty.call(reference, 'rules')) {
    validateSchemaRules(field, reference.rules, propertyPath(path, 'rules'), context);
  }
  if (Object.prototype.hasOwnProperty.call(reference, 'defaultValue')) {
    validateDefaultValue(
      field,
      reference.defaultValue,
      propertyPath(path, 'defaultValue'),
      context,
      definitions
    );
  }
}

/** 校验字段或数组元素定义是否正确配置 key 和 name。 */
function validateFieldIdentity(
  field: Record<string, unknown>,
  path: string,
  requiresIdentity: boolean,
  context: SchemaValidationContext
): void {
  if (requiresIdentity) {
    validateRequiredIdentifier(field, 'key', path, '字段 key', context);
    validateRequiredNonEmptyString(field, 'name', path, '字段名称', context);
    return;
  }
  (['key', 'name'] as const).forEach(property => {
    if (hasOwn(field, property)) {
      context.addError(
        'forbidden-property',
        propertyPath(path, property),
        `匿名字段定义不应包含 ${property}。`
      );
    }
  });
}

/** 校验字段公共可选属性的类型。 */
function validateOptionalPropertyTypes(
  field: Record<string, unknown>,
  path: string,
  context: SchemaValidationContext
): void {
  validateOptionalType(field, 'required', 'boolean', path, context);
  validateOptionalType(field, 'optional', 'boolean', path, context);
  validateOptionalType(field, 'omitNull', 'boolean', path, context);
  validateOptionalType(field, 'omitWhenHidden', 'boolean', path, context);
  validateOptionalType(field, 'hint', 'string', path, context);
  validateFieldHints(field.hints, propertyPath(path, 'hints'), context);
  validateOptionalType(field, 'component', 'string', path, context, true);
  validateOptionalType(field, 'componentDataKey', 'string', path, context, true);
  validateComponentDataKeyExpression(field.componentDataKey, path, context);

  if (hasOwn(field, 'componentProperties') && !isPlainRecord(field.componentProperties)) {
    context.addError(
      'invalid-type',
      propertyPath(path, 'componentProperties'),
      'componentProperties 必须是普通对象。'
    );
  }
}

/** 校验字段样式配置及其分类限制。 */
function validateFieldStyle(
  field: Record<string, unknown>,
  category: FieldCategory,
  path: string,
  context: SchemaValidationContext
): void {
  if (!hasOwn(field, 'style')) return;
  const stylePath = propertyPath(path, 'style');
  const style = field.style;
  if (!isPlainRecord(style)) {
    context.addError('invalid-type', stylePath, '字段 style 必须是普通对象。');
    return;
  }
  validateUnknownProperties(style, fieldStyleProperties, stylePath, context);
  if (!hasOwn(style, 'layout')) return;

  const layoutPath = propertyPath(stylePath, 'layout');
  if (category !== 'record') {
    context.addError('forbidden-property', layoutPath, 'style.layout 仅支持 record 字段。');
  } else if (style.layout !== 'vertical' && style.layout !== 'horizontal') {
    context.addError('invalid-value', layoutPath, 'style.layout 必须是 vertical 或 horizontal。');
  }
}

/** 校验字段辅助提示，并限制每个位置最多配置一条。 */
function validateFieldHints(
  value: unknown,
  path: string,
  context: SchemaValidationContext
): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    context.addError('invalid-type', path, 'hints 必须是数组。');
    return;
  }
  const positions = new Set<string>();
  const validPositions = new Set(['aboveLabel', 'belowLabel', 'aboveControl', 'belowControl']);
  const validTriggers = new Set(['static', 'hover', 'click']);
  value.forEach((item, index) => {
    const itemPath = `${path}[${index}]`;
    if (!isPlainRecord(item)) {
      context.addError('invalid-type', itemPath, '提示项必须是普通对象。');
      return;
    }
    const position = item.position;
    const trigger = item.trigger;
    if (typeof position !== 'string' || !validPositions.has(position)) {
      context.addError('invalid-value', propertyPath(itemPath, 'position'), '提示位置无效。');
    } else if (positions.has(position)) {
      context.addError('invalid-value', propertyPath(itemPath, 'position'), '同一位置只能配置一条提示。');
    } else {
      positions.add(position);
    }
    if (typeof trigger !== 'string' || !validTriggers.has(trigger)) {
      context.addError('invalid-value', propertyPath(itemPath, 'trigger'), '提示触发器无效。');
    }
    if (typeof item.content !== 'string' || item.content.trim().length === 0) {
      context.addError('invalid-value', propertyPath(itemPath, 'content'), '提示内容必须是非空字符串。');
    }
  });
}

/** 校验展示位：数组元素位置禁止配置，其余位置检查元素结构。 */
function validateFieldAffixScope(
  field: Record<string, unknown>,
  path: string,
  allowAffixes: boolean,
  context: SchemaValidationContext
): void {
  if (!hasOwn(field, 'affixes')) return;
  const affixesPath = propertyPath(path, 'affixes');
  if (!allowAffixes) {
    context.addError(
      'forbidden-property',
      affixesPath,
      '数组元素不支持 affixes。'
    );
    return;
  }
  validateFieldAffixes(field.affixes, affixesPath).forEach(issue => {
    context.addError(issue.code, issue.path, issue.message);
  });
  validateTallFieldControlAffixes(field.category, field.affixes, affixesPath).forEach(issue => {
    context.addError(issue.code, issue.path, issue.message);
  });
}

/** 限制输出省略策略仅用于拥有 key 和 name 的命名字段位置。 */
function validateOutputOmissionScope(
  field: Record<string, unknown>,
  path: string,
  requiresIdentity: boolean,
  context: SchemaValidationContext
): void {
  if (requiresIdentity) return;
  (['optional', 'omitNull', 'omitWhenHidden'] as const).forEach(property => {
    if (!hasOwn(field, property)) return;
    context.addError(
      'forbidden-property',
      propertyPath(path, property),
      `${property} 仅适用于拥有 key 的命名字段。`
    );
  });
}

/** 校验 componentDataKey 调用表达式及参数引用的基础格式。 */
function validateComponentDataKeyExpression(
  value: unknown,
  fieldPath: string,
  context: SchemaValidationContext
): void {
  if (typeof value !== 'string' || !value.trim()) return;
  const path = propertyPath(fieldPath, 'componentDataKey');
  try {
    const expression = parseComponentDataExpression(value);
    expression.parameters.forEach(parameter => {
      const reference = parameter.fieldReference;
      const valid = isRelativeFieldReference(reference)
        ? Boolean(parseRelativeFieldReference(reference))
        : reference.includes('.');
      if (!valid) {
        context.addError(
          'invalid-value',
          path,
          `组件数据参数“${parameter.name}”的字段引用“${reference}”`
          + '格式无效。'
        );
      }
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    context.addError('invalid-value', path, `componentDataKey 表达式无效：${reason}`);
  }
}

/** 校验字段分类对应的必需属性和禁止属性。 */
function validateFieldCategoryConfiguration(
  field: FormField,
  rawField: Record<string, unknown>,
  path: string,
  definitions: FormFieldDefinitions,
  context: SchemaValidationContext
): void {
  if (field.category === 'basic') {
    validateBasicField(field, rawField, path, context);
    validateForbiddenProperties(
      rawField,
      ['element', 'fields', 'kvDef'],
      path,
      '基础字段',
      context
    );
    return;
  }

  validateForbiddenProperties(rawField, basicOnlyProperties, path, `${field.category} 字段`, context);
  if (field.category === 'array') {
    validateForbiddenProperties(
      rawField,
      ['fields', 'kvDef'],
      path,
      '数组字段',
      context
    );
    if (!hasOwn(rawField, 'element')) {
      context.addError('missing-property', propertyPath(path, 'element'), '数组字段缺少必需的 element 元素定义。');
    } else {
      validateField(
        rawField.element,
        propertyPath(path, 'element'),
        false,
        definitions,
        context,
        false
      );
    }
    return;
  }

  if (field.category === 'object') {
    validateForbiddenProperties(
      rawField,
      ['element', 'kvDef'],
      path,
      '对象字段',
      context
    );
    if (!hasOwn(rawField, 'fields')) {
      context.addError(
        'missing-property',
        propertyPath(path, 'fields'),
        '对象字段缺少必需的 fields 字段列表。'
      );
    } else if (!Array.isArray(rawField.fields)) {
      context.addError(
        'invalid-type',
        propertyPath(path, 'fields'),
        '对象字段的 fields 必须是数组。'
      );
    } else {
      validateFieldList(
        rawField.fields,
        propertyPath(path, 'fields'),
        definitions,
        context
      );
    }
    return;
  }

  validateForbiddenProperties(
    rawField,
    ['element', 'fields'],
    path,
    'record 字段',
    context
  );
  validateRecordKeyValueDefinition(rawField, path, definitions, context);
}

/** 校验 record 字段的动态 key 与统一 value 定义。 */
function validateRecordKeyValueDefinition(
  rawField: Record<string, unknown>,
  path: string,
  definitions: FormFieldDefinitions,
  context: SchemaValidationContext
): void {
  const kvDefPath = propertyPath(path, 'kvDef');
  if (!hasOwn(rawField, 'kvDef')) {
    context.addError(
      'missing-property',
      kvDefPath,
      'record 字段缺少必需的 kvDef。'
    );
    return;
  }
  if (!isPlainRecord(rawField.kvDef)) {
    context.addError('invalid-type', kvDefPath, 'record 字段的 kvDef 必须是普通对象。');
    return;
  }

  validateUnknownProperties(
    rawField.kvDef,
    recordKeyValueDefinitionProperties,
    kvDefPath,
    context
  );
  if (!hasOwn(rawField.kvDef, 'key')) {
    context.addError(
      'missing-property',
      propertyPath(kvDefPath, 'key'),
      'record 字段缺少必需的 key 定义。'
    );
  } else {
    validateRecordKeyDefinition(rawField.kvDef.key, kvDefPath, context);
  }
  if (!hasOwn(rawField.kvDef, 'value')) {
    context.addError(
      'missing-property',
      propertyPath(kvDefPath, 'value'),
      'record 字段缺少必需的 value 定义。'
    );
  } else {
    validateField(
      rawField.kvDef.value,
      propertyPath(kvDefPath, 'value'),
      false,
      definitions,
      context
    );
  }
}

/** 校验 record 字符串 key 的编辑配置和校验规则。 */
function validateRecordKeyDefinition(
  value: unknown,
  kvDefPath: string,
  context: SchemaValidationContext
): void {
  const keyPath = propertyPath(kvDefPath, 'key');
  if (!isPlainRecord(value)) {
    context.addError('invalid-type', keyPath, 'record 字段的 key 定义必须是普通对象。');
    return;
  }
  validateUnknownProperties(
    value,
    recordKeyDefinitionProperties,
    keyPath,
    context
  );
  validateOptionalPropertyTypes(value, keyPath, context);
  validateFieldConfigurationConflicts(value, keyPath, context);
  const keyField: FormField = {
    ...(value as FormRecordKeyDefinition),
    category: 'basic',
    dataType: 'string',
    required: true
  };
  validateSchemaRules(
    keyField,
    value.rules,
    propertyPath(keyPath, 'rules'),
    context
  );
  if (hasOwn(value, 'defaultValue')) {
    validateDefaultValue(
      keyField,
      value.defaultValue,
      propertyPath(keyPath, 'defaultValue'),
      context
    );
  }
}

/** 校验基础字段的数据类型及专属属性。 */
function validateBasicField(
  field: FormField,
  rawField: Record<string, unknown>,
  path: string,
  context: SchemaValidationContext
): void {
  if (!hasOwn(rawField, 'dataType')) {
    context.addError('missing-property', propertyPath(path, 'dataType'), '基础字段缺少必需的 dataType。');
    return;
  }
  if (!dataTypes.has(field.dataType as DataType)) {
    context.addError(
      'invalid-value',
      propertyPath(path, 'dataType'),
      '基础字段 dataType 必须是 string、number、boolean、date、datetime 或 time。'
    );
  }
}
