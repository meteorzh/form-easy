/** 表单结构支持的字段分类。 */
export type FieldCategory = 'basic' | 'array' | 'object' | 'record';

/** 基础字段支持的数据类型。 */
export type DataType = 'string' | 'number' | 'boolean' | 'date' | 'datetime' | 'time';

/** 基础字段渲染器约定的内置组件键。 */
export type DefaultBasicFieldComponentKey =
  | 'input'
  | 'input-number'
  | 'bool'
  | 'date'
  | 'datetime'
  | 'time'
  | 'select';

/**
 * 基础字段组件注册键。
 *
 * 内置键可获得代码补全，同时允许业务方使用任意自定义字符串。
 */
export type BasicFieldComponentKey = DefaultBasicFieldComponentKey | (string & {});

/** 组件数据加载器的注册键，允许业务方使用任意字符串。 */
export type ComponentDataKey = string & {};

/** 第一阶段字段校验支持的规则类型。 */
export type FieldValidationRuleType =
  | 'minLength'
  | 'maxLength'
  | 'min'
  | 'max'
  | 'pattern'
  | 'enum';

/** 描述一个可序列化的同步字段校验规则。 */
export interface FieldValidationRule {
  /** 当前校验规则的类型。 */
  type: FieldValidationRuleType;
  /** 当前规则使用的比较值。 */
  value: unknown;
  /** 校验失败时展示的自定义错误信息。 */
  message?: string;
}

/** 所有 form-easy 字段组件支持的操作命令。 */
export type ComponentHandle = 'show' | 'hide' | 'disable' | 'enable' | 'clear' | 'change';

/** 字段操作实际生效后触发的事件。 */
export type ComponentEventName =
  | 'onShow'
  | 'onHide'
  | 'onDisabled'
  | 'onEnabled'
  | 'onClear'
  | 'onChange';

/** 当前事件流中已经触发过的事件唯一标识列表。 */
export type EventFlowHistory = readonly string[];

/** 当前字段支持绑定的目标属性。 */
export type BindingTarget = 'visible' | 'enable' | 'value';

/** 字段绑定中参数名到源字段引用的映射。 */
export type FieldBindingParams = Record<string, string>;

/** 声明一组源字段如何共同计算当前字段的目标属性。 */
export interface FieldBinding {
  /** 当前字段需要同步的目标属性。 */
  target: BindingTarget;
  /** resolver 参数名到相对或完整源字段标识的映射。 */
  params: FieldBindingParams;
  /**
   * 根据全部命名源字段参数计算目标值的 JavaScript 函数体。
   * visible 和 enable 会将返回值转换为布尔值，value 直接使用返回值。
   */
  resolver?: string;
}

/** 声明其他字段的事件如何控制当前字段。 */
export interface EventSubscription {
  /** 事件源所属表单的键。 */
  sourceFormKey: string;
  /** 事件源字段的完整唯一标识。 */
  sourceFieldKey: string;
  /** 事件源字段触发的事件。 */
  eventName: ComponentEventName;
  /** 订阅目标字段需要执行的操作命令。 */
  handle: ComponentHandle;
}

/** 字段展示内容可以出现的四个位置。 */
export type FieldAffixSlot =
  | 'labelBefore'
  | 'labelAfter'
  | 'controlBefore'
  | 'controlAfter';

/** 展示元素支持的类型。 */
export type FieldAffixType = 'text' | 'link' | 'image' | 'icon';

/** 展示元素可以绑定的原生事件。双击的 DOM 名称是 dblclick。 */
export type FieldAffixNativeEvent =
  | 'click'
  | 'dblclick'
  | 'mousedown'
  | 'mouseup'
  | 'mouseenter'
  | 'mouseleave'
  | 'contextmenu';

/** 把一个原生事件映射成使用者自己的事件名。 */
export interface FieldAffixEventBinding {
  /** 触发用户事件的原生事件名。 */
  event: FieldAffixNativeEvent;
  /** 使用者识别事件的稳定名称。 */
  name: string;
  /** 随事件原样传出的静态 JSON 数据。 */
  payload?: unknown;
}

/** 所有展示元素都可以配置的用户事件。 */
interface FieldAffixEvents {
  /** 原生事件到用户事件名的映射。 */
  events?: FieldAffixEventBinding[];
}

/** 普通展示文本。 */
export interface FieldAffixText extends FieldAffixEvents {
  /** 展示元素类型。 */
  type: 'text';
  /** 展示文本，按纯文本渲染。 */
  text: string;
}

/** 可导航或派发用户事件的展示链接。 */
export interface FieldAffixLink extends FieldAffixEvents {
  /** 展示元素类型。 */
  type: 'link';
  /** 链接可见文本。 */
  text: string;
  /** 可选的导航地址。与 events 至少配置一个。 */
  href?: string;
  /** 导航目标。只有存在 href 时才能配置。 */
  target?: '_self' | '_blank';
}

/** 可打开大图的展示图片。尺寸由字段壳决定。 */
export interface FieldAffixImage extends FieldAffixEvents {
  /** 展示元素类型。 */
  type: 'image';
  /** 图片地址。 */
  src: string;
  /** 图片替代文本。 */
  alt: string;
}

/** 固定尺寸的展示图标。配置 events 后可以响应原生事件。 */
export interface FieldAffixIcon extends FieldAffixEvents {
  /** 展示元素类型。 */
  type: 'icon';
  /** 图标地址。 */
  src: string;
  /** 可选的图标替代文本。省略时对辅助技术隐藏。 */
  alt?: string;
}

/** 一个展示位元素。 */
export type FieldAffix =
  | FieldAffixText
  | FieldAffixLink
  | FieldAffixImage
  | FieldAffixIcon;

/** 字段四个展示位的配置。 */
export interface FieldAffixes {
  /** 标签文本之前的展示元素。 */
  labelBefore?: FieldAffix[];
  /** 标签文本之后的展示元素。 */
  labelAfter?: FieldAffix[];
  /** 控件之前的展示元素。 */
  controlBefore?: FieldAffix[];
  /** 控件之后的展示元素。 */
  controlAfter?: FieldAffix[];
}

/** 字段辅助提示相对标签或控件的显示位置。 */
export type FormFieldHintPosition =
  | 'aboveLabel'
  | 'belowLabel'
  | 'aboveControl'
  | 'belowControl';

/** 字段辅助提示的触发方式。hover 同时支持键盘 focus。 */
export type FormFieldHintTrigger = 'static' | 'hover' | 'click';

/** 一条纯文本字段辅助提示。 */
export interface FormFieldHint {
  /** 提示相对 label 或 control 的上下位置。 */
  position: FormFieldHintPosition;
  /** 提示触发方式。 */
  trigger: FormFieldHintTrigger;
  /** 按纯文本渲染的提示内容。 */
  content: string;
}

/** Record 条目中键和值的排列方向。 */
export type RecordFieldLayout = 'vertical' | 'horizontal';

/** 字段渲染的样式与布局配置。 */
export interface FormFieldStyle {
  /** Record 键值布局。省略时沿用响应式布局。 */
  layout?: RecordFieldLayout;
}

/** 所有字段分类共享的实例配置。 */
export interface FormFieldCommonConfiguration {
  /** 字段渲染的样式与布局配置。 */
  style?: FormFieldStyle;
  /** 当前字段是否必填。 */
  required?: boolean;
  /** 当前字段按顺序执行的同步校验规则。 */
  rules?: FieldValidationRule[];
  /** 未提供运行时数据时使用的默认值。 */
  defaultValue?: unknown;
  /** 旧版字段提示文本，等价于 belowLabel + static。 */
  hint?: string;
  /** 字段辅助提示列表；每个位置最多配置一条。 */
  hints?: FormFieldHint[];
  /** 标签和控件两侧的只读展示内容。 */
  affixes?: FieldAffixes;
  /** 当前字段拥有的事件订阅配置。 */
  eventSubscriptions?: EventSubscription[];
  /** 当前字段拥有的单向绑定配置。 */
  binds?: FieldBinding[];
}

/** 基础字段专属的组件渲染配置。 */
export interface BasicFieldComponentConfiguration {
  /** 优先于数据类型默认组件使用的已注册组件键。 */
  component?: BasicFieldComponentKey;
  /** 透传给已注册自定义组件的属性。 */
  componentProperties?: Record<string, unknown>;
  /** 直接提供给组件的数据，优先于 componentDataKey。 */
  componentData?: unknown;
  /** 用于通过组件数据解析器加载数据的业务键或带字段参数的调用表达式。 */
  componentDataKey?: ComponentDataKey;
}

/** 基础字段定义。 */
export interface BasicFieldDefinition
  extends FormFieldCommonConfiguration,
  BasicFieldComponentConfiguration {
  /** 当前字段的渲染分类。 */
  category: 'basic';
  /** 当前基础字段值的数据类型。 */
  dataType: DataType;
  /** 基础字段不允许配置数组元素。 */
  element?: never;
  /** 基础字段不允许配置对象子字段。 */
  fields?: never;
  /** 基础字段不允许配置 record 键值定义。 */
  kvDef?: never;
}

/** 数组字段定义。 */
export interface ArrayFieldDefinition extends FormFieldCommonConfiguration {
  /** 当前字段的渲染分类。 */
  category: 'array';
  /** 数组中每个元素使用的匿名字段节点。 */
  element: AnonymousFormFieldNode;
  /** 数组字段不允许配置基础数据类型。 */
  dataType?: never;
  /** 数组字段不允许配置基础组件。 */
  component?: never;
  /** 数组字段不允许配置基础组件属性。 */
  componentProperties?: never;
  /** 数组字段不允许配置基础组件静态数据。 */
  componentData?: never;
  /** 数组字段不允许配置基础组件数据键。 */
  componentDataKey?: never;
  /** 数组字段不允许配置对象子字段。 */
  fields?: never;
  /** 数组字段不允许配置 record 键值定义。 */
  kvDef?: never;
}

/** 对象字段定义。 */
export interface ObjectFieldDefinition extends FormFieldCommonConfiguration {
  /** 当前字段的渲染分类。 */
  category: 'object';
  /** 对象中包含的命名字段节点。 */
  fields: NamedFormFieldNode[];
  /** 对象字段不允许配置基础数据类型。 */
  dataType?: never;
  /** 对象字段不允许配置基础组件。 */
  component?: never;
  /** 对象字段不允许配置基础组件属性。 */
  componentProperties?: never;
  /** 对象字段不允许配置基础组件静态数据。 */
  componentData?: never;
  /** 对象字段不允许配置基础组件数据键。 */
  componentDataKey?: never;
  /** 对象字段不允许配置数组元素。 */
  element?: never;
  /** 对象字段不允许配置 record 键值定义。 */
  kvDef?: never;
}

/** record 字段定义。 */
export interface RecordFieldDefinition extends FormFieldCommonConfiguration {
  /** 当前字段的渲染分类。 */
  category: 'record';
  /** record 动态键和值的统一定义。 */
  kvDef: FormRecordKeyValueDefinition;
  /** record 字段不允许配置基础数据类型。 */
  dataType?: never;
  /** record 字段不允许配置基础组件。 */
  component?: never;
  /** record 字段不允许配置基础组件属性。 */
  componentProperties?: never;
  /** record 字段不允许配置基础组件静态数据。 */
  componentData?: never;
  /** record 字段不允许配置基础组件数据键。 */
  componentDataKey?: never;
  /** record 字段不允许配置数组元素。 */
  element?: never;
  /** record 字段不允许配置对象子字段。 */
  fields?: never;
}

/** 不包含字段位置约束的分类字段定义。 */
export type FormFieldDefinition =
  | BasicFieldDefinition
  | ArrayFieldDefinition
  | ObjectFieldDefinition
  | RecordFieldDefinition;

/** 命名字段必须携带的身份和输出控制配置。 */
export interface NamedFormFieldIdentity {
  /** 用于读写字段值的键。 */
  key: string;
  /** 面向用户展示的字段名称。 */
  name: string;
  /** 是否允许用户控制当前字段是否存在于最终输出对象中。 */
  optional?: boolean;
  /** 值为 null 或 undefined 时是否从父级输出对象中省略当前字段。 */
  omitNull?: boolean;
  /** 字段隐藏时是否从父级输出对象中省略当前字段。 */
  omitWhenHidden?: boolean;
}

/** 匿名字段禁止携带的身份和输出控制配置。 */
export interface AnonymousFormFieldIdentity {
  /** 匿名字段不允许配置字段键。 */
  key?: never;
  /** 匿名字段不允许配置字段名称。 */
  name?: never;
  /** 匿名字段不允许配置可选输出。 */
  optional?: never;
  /** 匿名字段不允许配置空值省略。 */
  omitNull?: never;
  /** 匿名字段不允许配置隐藏省略。 */
  omitWhenHidden?: never;
}

/** 表单顶层或对象内部使用的命名字段。 */
export type NamedFormField = FormFieldDefinition & NamedFormFieldIdentity;

/** definitions、数组元素或 record value 使用的匿名字段。 */
export type AnonymousFormField = FormFieldDefinition & AnonymousFormFieldIdentity;

/** 字段引用允许覆盖的通用实例配置。 */
export interface FormFieldReferenceCommonOverrides {
  /** 整份替换模板的样式与布局配置。 */
  style?: FormFieldStyle;
  /** 覆盖模板的必填状态。 */
  required?: boolean;
  /** 覆盖模板的同步校验规则。 */
  rules?: FieldValidationRule[];
  /** 覆盖模板的默认值。 */
  defaultValue?: unknown;
  /** 覆盖模板的提示文本。 */
  hint?: string;
  /** 覆盖模板的字段辅助提示。 */
  hints?: FormFieldHint[];
  /** 整份替换模板的展示位配置。 */
  affixes?: FieldAffixes;
  /** 覆盖模板的组件属性。 */
  componentProperties?: Record<string, unknown>;
  /** 覆盖模板的组件静态数据。 */
  componentData?: unknown;
  /** 覆盖模板的组件数据键。 */
  componentDataKey?: ComponentDataKey;
  /** 覆盖模板的事件订阅配置。 */
  eventSubscriptions?: EventSubscription[];
  /** 覆盖模板的单向绑定配置。 */
  binds?: FieldBinding[];
}

/** 命名位置使用的字段定义引用。 */
export interface NamedFormFieldReference
  extends FormFieldReferenceCommonOverrides,
  NamedFormFieldIdentity {
  /** definitions 中需要引用的字段定义名称。 */
  $ref: string;
}

/** 匿名位置使用的字段定义引用。 */
export interface AnonymousFormFieldReference
  extends FormFieldReferenceCommonOverrides,
  AnonymousFormFieldIdentity {
  /** definitions 中需要引用的字段定义名称。 */
  $ref: string;
}

/** 命名字段列表中允许出现的内联字段或字段定义引用。 */
export type NamedFormFieldNode = NamedFormField | NamedFormFieldReference;

/** 匿名字段位置允许出现的内联字段或字段定义引用。 */
export type AnonymousFormFieldNode = AnonymousFormField | AnonymousFormFieldReference;

/** record 字段中固定为字符串类型的动态 key 编辑定义。 */
export interface FormRecordKeyDefinition extends BasicFieldComponentConfiguration {
  /** 动态键编辑器的名称。 */
  name?: string;
  /** 动态键编辑器的提示文本。 */
  hint?: string;
  /** 动态键编辑器的字段辅助提示。 */
  hints?: FormFieldHint[];
  /** 动态键执行的同步校验规则。 */
  rules?: FieldValidationRule[];
  /** 新增条目时使用的默认键。 */
  defaultValue?: unknown;
}

/** record 字段中动态 key 和统一 value 的配置。 */
export interface FormRecordKeyValueDefinition {
  /** 动态属性名定义；数据类型固定为 string。 */
  key: FormRecordKeyDefinition;
  /** 每个动态属性值使用的匿名字段节点。 */
  value: AnonymousFormFieldNode;
}

/** 解析或渲染阶段使用的字段类型，字段身份由实际所在位置决定。 */
export type ResolvedFormField = FormFieldDefinition & Partial<NamedFormFieldIdentity>;

/**
 * 兼容原有 API 的字段类型。
 *
 * schema 声明应优先使用 NamedFormField 或 AnonymousFormField；解析器与渲染器
 * 可继续使用此类型处理已经脱离原始声明位置的字段。
 */
export type FormField = ResolvedFormField;

/** 兼容原有 API 的宽松字段引用类型。 */
export interface FormFieldReference extends FormFieldReferenceCommonOverrides {
  /** definitions 中需要引用的字段定义名称。 */
  $ref: string;
  /** 命名位置覆盖后的字段键。 */
  key?: string;
  /** 命名位置覆盖后的字段名称。 */
  name?: string;
  /**
   * 仅命名引用位置有效，不是 required 的反义。
   * 为 true 时，该属性是否写入父级输出由独立的存在状态决定，使用方可以在标签区域切换，就是让用户可以明确指定这个字段值是否设值；
   * 未设置表示属性不存在，和值明确为 null 不是一回事。匿名引用不允许配置。
   */
  optional?: boolean;
  /** 值为 null 或 undefined 时是否从父级输出对象中省略该命名字段。匿名引用不允许配置。 */
  omitNull?: boolean;
  /** 字段隐藏时是否省略命名字段。 */
  omitWhenHidden?: boolean;
}

/** 兼容原有 API 的任意位置字段节点类型。 */
export type FormFieldNode = FormField | FormFieldReference;

/** 兼容原有 API 的数组元素节点类型。 */
export type FormArrayElementNode = AnonymousFormFieldNode;

/** 兼容原有 API 的字段引用覆盖配置。 */
export type FormFieldReferenceOverrides = Omit<FormFieldReference, '$ref'>;

/** 数据类型未显式配置 component 时使用的默认组件键映射。 */
export const defaultBasicFieldComponentKeyByDataType: Readonly<Record<
  DataType,
  DefaultBasicFieldComponentKey
>> = {
  string: 'input',
  number: 'input-number',
  boolean: 'bool',
  date: 'date',
  datetime: 'datetime',
  time: 'time'
};

/** 获取数据类型对应的默认基础字段组件键。 */
export function getDefaultBasicFieldComponentKey(
  dataType?: DataType
): DefaultBasicFieldComponentKey {
  return defaultBasicFieldComponentKeyByDataType[dataType ?? 'string'];
}
