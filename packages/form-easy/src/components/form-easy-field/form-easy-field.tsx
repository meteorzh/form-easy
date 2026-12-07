import { Component, Event, EventEmitter, h, Method, Prop, State, Watch } from '@stencil/core';
import {
  parseComponentDataExpression,
  type ComponentDataExpression
} from '../../component-data-expression';
import {
  affixNativeEventProp,
  fieldAffixNativeEvents,
  fieldAffixPart,
  fieldAffixSide,
  isModifiedAffixClick,
  isTallFieldCategory,
  readFieldAffixes,
  type RenderedFieldAffix,
  type RenderedFieldAffixEvent
} from '../../field-affix';
import type { FieldAffixNativeEvent, FieldAffixSlot } from '../../form-field-types';
import {
  isRelativeFieldReference,
  resolveRelativeFieldId
} from '../../field-reference';
import type { FormFieldDefinitions } from '../../form-field-definition-resolver';
import {
  getGlobalComponentDataManager,
  type ComponentDataManager
} from '../../managers/component-data-manager';
import {
  getGlobalEndpointManager,
  type EndpointManager
} from '../../managers/endpoint-manager';
import { globalEventCenter, type EventCenter } from '../../managers/event-center';
import {
  synchronizeFormFieldValue,
  type FormValueStore
} from '../../managers/form-value-store';
import {
  getGlobalBasicFieldRenderer,
  type BasicFieldRenderer
} from '../../renderers/basic-field-renderer';
import { defaultH5BasicFieldRenderer } from '../../renderers/h5-basic-field-renderer';
import { validateFieldValue } from '../../validation/field-validator';
import type {
  ComponentDataResolverParams,
  ComponentEventName,
  ComponentHandle,
  ComponentValidationResult,
  EventFlowHistory,
  FieldBinding,
  FieldPresenceChangeDetail,
  FieldVisibilityChangeDetail,
  FieldValidationErrorType,
  FormField,
  FormFieldHint,
  FormFieldHintPosition,
  HandleTarget,
  LabelPosition
} from '../../types';

/** 当前浏览器是否支持 Popover API。 */
function supportsPopover(): boolean {
  return typeof HTMLElement !== 'undefined'
    && typeof HTMLElement.prototype.showPopover === 'function';
}

/** 渲染单个字段，并提供通用的 form-easy 组件操作。 */
@Component({ tag: 'form-easy-field', styleUrl: 'form-easy-field.css' })
export class FormEasyField implements HandleTarget {
  /** 待渲染的字段定义。 */
  @Prop() field!: FormField;
  /** 分配给当前字段的完整唯一标识。 */
  @Prop() fieldId!: string;
  /** 当前字段值。 */
  @Prop() value: unknown;
  /** 当前命名字段是否存在于父级原始值对象中。 */
  @Prop() valuePresent = true;
  /** 用于解析事件源标识的表单键。 */
  @Prop() formKey!: string;

  /** 标识用户事件所属的运行时表单实例。 */
  @Prop() formInstanceId?: symbol;
  /** 字段标签相对于编辑器的位置。 */
  @Prop() labelPosition: LabelPosition = 'left';
  /** 父级对象或数组字段是否处于禁用状态。 */
  @Prop() parentDisabled = false;
  /**
   * 当前字段所属表单指定的基础字段渲染器。
   * undefined 使用全局渲染器，null 强制使用默认 H5 渲染。
   */
  @Prop() basicFieldRenderer?: BasicFieldRenderer | null;
  /** 当前表单覆盖全局配置的组件数据管理器。 */
  @Prop() componentDataManager?: ComponentDataManager;
  /** 当前表单覆盖全局配置的异步服务端点管理器。 */
  @Prop() endpointManager?: EndpointManager;
  /** 表单内所有字段共用的事件路由器。 */
  @Prop() eventCenter: EventCenter = globalEventCenter;
  /** 当前表单共享的字段值存储。 */
  @Prop() formValueStore?: FormValueStore;
  /** 当前表单中可通过 $ref 使用的可复用字段定义。 */
  @Prop() fieldDefinitions: FormFieldDefinitions = {};
  /** 当前字段在表单结构中的实际渲染深度。 */
  @Prop() renderDepth = 0;
  /** 表单允许渲染的最大嵌套深度。 */
  @Prop() maxRenderDepth = 32;
  /** 向父级渲染器通知字段值变更。 */
  @Event() valueChange!: EventEmitter<unknown>;
  /** 向根表单通知当前字段的可见状态发生变化。 */
  @Event() fieldVisibilityChange!: EventEmitter<FieldVisibilityChangeDetail>;
  /** 向根表单通知 optional 字段的输出存在状态发生变化。 */
  @Event() fieldPresenceChange!: EventEmitter<FieldPresenceChangeDetail>;

  /** 当前可见状态。 */
  @State() private visible = true;
  /** 当前禁用状态。 */
  @State() private disabled = false;
  /** 当前 optional 字段是否存在于最终输出对象中。 */
  @State() private outputPresent = true;
  /** 本地维护的字段值。 */
  @State() private currentValue: unknown;
  /** 已为当前组件准备完成的数据。 */
  @State() private componentData: unknown;
  /** 组件数据是否仍在加载。 */
  @State() private componentDataLoading = false;
  /** 组件数据加载失败时保留的错误。 */
  @State() private componentDataError?: Error;
  /** 当前字段首个未通过规则的错误信息。 */
  @State() private validationError?: string;
  /** 当前通过 click 打开的辅助提示位置。 */
  @State() private activeHintPosition?: FormFieldHintPosition;
  /** 当前通过鼠标或 focus 激活的辅助提示位置。 */
  @State() private hoveredHintPosition?: FormFieldHintPosition;
  /** 当前键盘焦点所在的辅助提示位置。 */
  @State() private focusedHintPosition?: FormFieldHintPosition;
  /** 当前字段校验错误来自用户值还是 schema 配置。 */
  @State() private validationErrorType?: FieldValidationErrorType;
  /** 当前基础字段渲染组件主动报告的内部校验结果。 */
  private componentValidationResult?: ComponentValidationResult;
  /** 最近一次已经输出到控制台的规则配置错误。 */
  private lastLoggedValidationConfigurationError?: string;
  /** 是否已经允许向用户展示普通字段值校验错误。 */
  private validationFeedbackActive = false;
  /** 已注册事件订阅的清理回调。 */
  private unsubscribe: Array<() => void> = [];
  /** 供框架渲染适配器挂载视图的稳定宿主元素。 */
  private rendererHost?: HTMLDivElement;
  /** 当前 record 结构组件，用于合并动态 key 校验结果。 */
  private recordElement?: HTMLElement & {
    /** 校验 record 内部动态 key。 */
    validateEntries(): Promise<boolean>;
  };
  /** 上一次实际用于渲染的适配器，用于切换时正确卸载。 */
  private activeRenderer?: BasicFieldRenderer;
  /** 用于取消已过期组件数据请求的控制器。 */
  private componentDataAbortController?: AbortController;
  /** 当前 componentDataKey 解析后的调用表达式。 */
  private componentDataExpression?: ComponentDataExpression;
  /** 已从参数源事件中收集的组件数据解析参数。 */
  private componentDataResolverParams: ComponentDataResolverParams = {};
  /** 已经收到初始化值的动态参数名。 */
  private readonly readyComponentDataParameterNames = new Set<string>();
  /** optional 字段是否已经拥有可恢复的真实值。 */
  private hasRetainedValue = false;
  /** 组件数据动态参数事件订阅的清理函数。 */
  private componentDataParameterUnsubscribe: Array<() => void> = [];
  /** 加载失败的展示图片标识。 */
  @State() private brokenAffixImages: string[] = [];
  /** 挂在 document.body 上的大图蒙层。 */
  /** 可交互提示的浮层元素，按提示位置索引。 */
  private readonly hintLayers = new Map<FormFieldHintPosition, HTMLElement>();
  /** 是否正在跟随页面滚动和窗口尺寸变化更新提示位置。 */
  private hintLayerTracking = false;
  private previewRoot?: HTMLDivElement;
  /** 打开大图的缩略图按钮，关闭后恢复焦点。 */
  private previewOpener?: HTMLElement;

  /** 初始化本地字段值和事件订阅。 */
  componentWillLoad(): void {
    this.currentValue = this.value ?? null;
    this.outputPresent = this.field.optional === true
      ? this.valuePresent
      : true;
    this.hasRetainedValue = this.valuePresent;
    this.validateCurrentValue();
    this.registerSubscriptions();
    this.configureComponentData();
  }

  /** 将根表单传入的新字段值同步到当前字段。 */
  @Watch('value')
  syncExternalValue(newValue: unknown): void {
    this.currentValue = newValue ?? null;
    if (this.valuePresent) this.hasRetainedValue = true;
    this.synchronizeStoredValue(this.currentValue);
    this.validateCurrentValue();
  }

  /** 父级原始对象的属性存在状态变化后同步 optional 输出状态。 */
  @Watch('valuePresent')
  syncExternalPresence(valuePresent: boolean): void {
    if (this.field.optional !== true || this.outputPresent === valuePresent) return;
    this.outputPresent = valuePresent;
    if (valuePresent) this.hasRetainedValue = true;
    this.validateCurrentValue();
    this.emitPresenceChange(true);
  }

  /**
   * 动态数组或 record 删除条目后，字段索引可能发生变化；此时迁移字段值分支，
   * 并按新的完整标识重新建立绑定与组件数据参数订阅。
   */
  @Watch('fieldId')
  migrateFieldId(newFieldId: string, oldFieldId: string): void {
    if (oldFieldId) this.emitVisibilityChange(false, oldFieldId);
    if (oldFieldId) this.emitPresenceChange(false, oldFieldId);
    oldFieldId && this.formValueStore?.deleteBranch(oldFieldId);
    this.synchronizeStoredValue(this.currentValue);
    this.unsubscribe.forEach(cleanup => cleanup());
    this.unsubscribe = [];
    this.registerSubscriptions();
    this.configureComponentData();
    this.emitVisibilityChange(true, newFieldId);
    this.emitPresenceChange(true, newFieldId);
  }

  /** 字段配置更新后重新注册绑定并解析组件数据。 */
  @Watch('field')
  reloadComponentData(): void {
    this.componentValidationResult = undefined;
    this.validateCurrentValue();
    this.unsubscribe.forEach(cleanup => cleanup());
    this.unsubscribe = [];
    this.registerSubscriptions();
    this.configureComponentData();
  }

  /** 父级禁用状态变化后重新计算当前字段的校验结果。 */
  @Watch('parentDisabled')
  validateParentDisabledState(): void {
    this.validateCurrentValue();
  }

  /** 表单级组件数据管理器更新后重新加载组件数据。 */
  @Watch('componentDataManager')
  reloadComponentDataManager(): void {
    void this.prepareComponentData();
  }

  /** 表单字段值存储变化后迁移当前值并重新建立参数订阅。 */
  @Watch('formValueStore')
  reloadFormValueStore(
    newStore?: FormValueStore,
    oldStore?: FormValueStore
  ): void {
    oldStore?.deleteBranch(this.fieldId);
    if (newStore) {
      synchronizeFormFieldValue(
        newStore,
        this.field,
        this.fieldId,
        this.currentValue,
        this.fieldDefinitions,
        this.maxRenderDepth
      );
    }
    this.unsubscribe.forEach(cleanup => cleanup());
    this.unsubscribe = [];
    this.registerSubscriptions();
    this.configureComponentData();
  }

  /** 当前字段被移除时释放事件订阅。 */
  disconnectedCallback(): void {
    this.emitVisibilityChange(false);
    this.emitPresenceChange(false);
    this.unsubscribe.forEach(cleanup => cleanup());
    this.unsubscribe = [];
    this.clearComponentDataParameterSubscriptions();
    this.componentDataAbortController?.abort();
    this.formValueStore?.deleteBranch(this.fieldId);
    if (this.rendererHost) this.activeRenderer?.unmount(this.rendererHost);
    this.closeAffixPreview();
    this.setHintLayerTracking(false);
  }

  /** 字段完成首次挂载后调用已注册的框架渲染适配器。 */
  componentDidLoad(): void {
    this.emitVisibilityChange(true);
    this.emitPresenceChange(true);
    this.renderWithAdapter();
    this.syncHintLayers();
  }

  /** 字段状态或属性更新后同步更新已注册的框架渲染适配器。 */
  componentDidUpdate(): void {
    this.renderWithAdapter();
    this.syncHintLayers();
  }

  /** 供事件中心或外部代码执行标准操作命令。 */
  @Method()
  async applyHandle(
    handle: ComponentHandle,
    value?: unknown,
    history: EventFlowHistory = []
  ): Promise<void> {
    if (handle === 'show' && !this.visible) {
      this.visible = true;
      this.emitVisibilityChange(true);
      this.publish('onShow', undefined, history);
    }
    if (handle === 'hide' && this.visible) {
      this.visible = false;
      this.componentValidationResult = undefined;
      this.emitVisibilityChange(true);
      this.publish('onHide', undefined, history);
    }
    if (handle === 'disable' && !this.disabled) {
      this.disabled = true;
      this.publish('onDisabled', undefined, history);
    }
    if (handle === 'enable' && this.disabled) {
      this.disabled = false;
      this.publish('onEnabled', undefined, history);
    }
    if (handle === 'clear' && this.currentValue !== undefined) {
      this.updateValue(this.createDefaultValue(), 'onClear', history);
    }
    if (handle === 'change' && value !== this.currentValue) {
      this.updateValue(value, 'onChange', history);
    }
    this.validateCurrentValue();
  }

  /** 执行当前字段的同步规则校验，并更新错误展示状态。 */
  @Method()
  async validate(): Promise<boolean> {
    this.validationFeedbackActive = true;
    const fieldValid = this.validateCurrentValue();
    const recordValid = this.field.category === 'record' && this.recordElement
      ? await this.recordElement.validateEntries()
      : true;
    return fieldValid && recordValid;
  }

  /** 字段失焦后开始展示普通值校验错误。 */
  private activateValidationFeedback = (): void => {
    this.validationFeedbackActive = true;
    this.validateCurrentValue();
  };

  /** 切换 optional 字段是否存在于最终输出对象中。 */
  private toggleOutputPresence = (): void => {
    if (this.effectiveDisabled || this.field.optional !== true) return;
    const nextPresent = !this.outputPresent;
    if (!nextPresent) this.componentValidationResult = undefined;
    if (
      nextPresent
      && !this.hasRetainedValue
      && Object.prototype.hasOwnProperty.call(this.field, 'defaultValue')
    ) {
      this.updateValue(
        this.cloneDefaultValue(this.field.defaultValue),
        'onChange'
      );
      this.hasRetainedValue = true;
    }
    this.outputPresent = nextPresent;
    this.validateCurrentValue();
    this.emitPresenceChange(true);
  };

  /** 处理嵌套对象或数组字段触发的值。 */
  private onNestedValueChange = (event: CustomEvent<unknown>): void => {
    event.stopPropagation();
    this.updateValue(event.detail, 'onChange');
  };

  /** 更新本地状态、冒泡值事件并路由配置的事件。 */
  private updateValue(
    value: unknown,
    eventName: ComponentEventName,
    history: EventFlowHistory = []
  ): void {
    this.currentValue = value;
    this.synchronizeStoredValue(value);
    this.validateCurrentValue();
    this.valueChange.emit(value);
    this.publish(eventName, value, history);
  }

  /** 通过共享事件中心发布组件事件。 */
  private publish(
    eventName: ComponentEventName,
    value?: unknown,
    history: EventFlowHistory = []
  ): void {
    this.eventCenter.publish(this.fieldId, eventName, value, history);
  }

  /** 发布字段当前可见状态，供根表单重新生成对外输出。 */
  private emitVisibilityChange(
    connected: boolean,
    fieldId = this.fieldId
  ): void {
    this.fieldVisibilityChange.emit({
      fieldId,
      visible: this.visible,
      connected,
      affectsOutput: this.field.omitWhenHidden === true
    });
  }

  /** 发布 optional 字段当前是否应存在于最终输出对象中。 */
  private emitPresenceChange(
    connected: boolean,
    fieldId = this.fieldId
  ): void {
    if (this.field.optional !== true) return;
    this.fieldPresenceChange.emit({
      fieldId,
      present: this.outputPresent,
      connected
    });
  }

  /** 将当前字段及其嵌套后代值同步到表单字段值存储。 */
  private synchronizeStoredValue(value: unknown): void {
    if (!this.formValueStore) return;
    synchronizeFormFieldValue(
      this.formValueStore,
      this.field,
      this.fieldId,
      value,
      this.fieldDefinitions,
      this.maxRenderDepth
    );
  }

  /** 注册当前字段声明的所有事件订阅。 */
  private registerSubscriptions(): void {
    const bindings = this.field.binds ?? [];
    const eventSubscriptions = this.field.eventSubscriptions ?? [];

    if (bindings.length > 0) {
      if (eventSubscriptions.length > 0) {
        console.warn(
          `字段“${this.fieldId}”同时配置了 binds 和 eventSubscriptions；将以 binds 为准。`
        );
      }
      this.unsubscribe = bindings.flatMap(binding => this.registerBinding(binding));
      return;
    }

    this.unsubscribe = eventSubscriptions.map(subscription => {
      return this.eventCenter.subscribe(
        this.normalizeSourceFieldId(subscription.sourceFormKey, subscription.sourceFieldKey),
        subscription.eventName,
        this,
        subscription.handle
      );
    });
  }

  /** 为一个绑定目标的全部命名源参数注册值变化监听。 */
  private registerBinding(binding: FieldBinding): Array<() => void> {
    const parameterFieldIds = Object.entries(binding.params ?? {}).map(
      ([name, fieldReference]) => ({
        name,
        fieldId: this.resolveBindingParameterFieldId(fieldReference)
      })
    );
    if (
      parameterFieldIds.length === 0
      || parameterFieldIds.some(parameter => !parameter.fieldId)
    ) {
      console.error(`字段“${this.fieldId}”的 ${binding.target} 绑定参数配置无效。`);
      return [];
    }
    if (parameterFieldIds.length > 1 && !binding.resolver) {
      console.error(
        `字段“${this.fieldId}”的 ${binding.target} 绑定包含多个参数，必须配置 resolver。`
      );
      return [];
    }
    if (!this.formValueStore) {
      console.error(`字段“${this.fieldId}”未连接到表单字段值存储，无法执行绑定。`);
      return [];
    }
    return parameterFieldIds.map(parameter => (
      this.eventCenter.subscribe(
        parameter.fieldId!,
        'onChange',
        {
          applyHandle: (_handle, _sourceFieldValue, history) => {
            void this.applyBinding(binding, parameterFieldIds, history);
          }
        },
        'change'
      )
    ));
  }

  /** 将绑定参数中的相对或完整字段引用解析为运行时字段标识。 */
  private resolveBindingParameterFieldId(
    fieldReference: string
  ): string | undefined {
    if (isRelativeFieldReference(fieldReference)) {
      return resolveRelativeFieldId(this.fieldId, fieldReference);
    }
    return fieldReference.includes('.') ? fieldReference : undefined;
  }

  /** 读取全部最新源参数并计算当前字段的绑定目标。 */
  private async applyBinding(
    binding: FieldBinding,
    parameterFieldIds: Array<{ name: string; fieldId?: string }>,
    history: EventFlowHistory = []
  ): Promise<void> {
    const parameterNames = parameterFieldIds.map(parameter => parameter.name);
    const parameterValues = parameterFieldIds.map(parameter => (
      this.formValueStore!.getValue(parameter.fieldId!)
    ));
    const result = this.resolveBindingValue(
      binding,
      parameterNames,
      parameterValues
    );
    if (binding.target === 'value') {
      await this.applyHandle('change', result, history);
      return;
    }
    const effectiveResult = binding.resolver
      ? Boolean(result)
      : this.getDefaultBindingBoolean(result);
    const handle: ComponentHandle = binding.target === 'visible'
      ? effectiveResult ? 'show' : 'hide'
      : effectiveResult ? 'enable' : 'disable';
    await this.applyHandle(handle, undefined, history);
  }

  /** 使用 resolver 计算绑定结果，省略时直接返回唯一源参数值。 */
  private resolveBindingValue(
    binding: FieldBinding,
    parameterNames: string[],
    parameterValues: unknown[]
  ): unknown {
    if (!binding.resolver) return parameterValues[0];
    try {
      const resolver = new Function(
        ...parameterNames,
        binding.resolver
      ) as (...values: unknown[]) => unknown;
      return resolver(...parameterValues);
    } catch (error) {
      console.error(
        `字段“${this.fieldId}”的 ${binding.target} 绑定 resolver 执行失败。`,
        error
      );
      return binding.target === 'value' ? this.currentValue : false;
    }
  }

  /** 按默认规则将绑定源字段值转换为布尔值。 */
  private getDefaultBindingBoolean(sourceFieldValue: unknown): boolean {
    if (sourceFieldValue === undefined || sourceFieldValue === null) return false;
    if (typeof sourceFieldValue === 'number') return sourceFieldValue !== 0;
    if (typeof sourceFieldValue === 'string') return sourceFieldValue.length > 0;
    if (typeof sourceFieldValue === 'boolean') return sourceFieldValue;
    return Boolean(sourceFieldValue);
  }

  /** 将字段标识补全为带表单键前缀的完整唯一标识。 */
  private normalizeSourceFieldId(sourceFormKey: string, sourceFieldId: string): string {
    return sourceFieldId.startsWith(`${sourceFormKey}.`)
      ? sourceFieldId
      : `${sourceFormKey}.${sourceFieldId}`;
  }

  /** 创建适合当前字段分类的空值。 */
  private createDefaultValue(): unknown {
    if (Object.prototype.hasOwnProperty.call(this.field, 'defaultValue')) {
      return this.cloneDefaultValue(this.field.defaultValue);
    }
    if (this.field.category === 'array') return [];
    if (this.field.category === 'object') return null;
    return this.field.dataType === 'boolean' ? false : '';
  }

  /** 深复制对象或数组默认值，避免字段实例之间共享可变引用。 */
  private cloneDefaultValue(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map(item => this.cloneDefaultValue(item));
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, item]) => [
          key,
          this.cloneDefaultValue(item)
        ])
      );
    }
    return value;
  }

  /** 返回当前字段及其父级合并后的实际禁用状态。 */
  private get effectiveDisabled(): boolean {
    return this.disabled || this.parentDisabled;
  }

  /** 校验当前字段值；配置错误立即展示，值错误按交互状态展示。 */
  private validateCurrentValue(): boolean {
    if (
      !this.visible
      || this.effectiveDisabled
      || (this.field.optional === true && !this.outputPresent)
    ) {
      this.validationError = undefined;
      this.validationErrorType = undefined;
      this.lastLoggedValidationConfigurationError = undefined;
      return true;
    }
    const fieldResult = validateFieldValue(this.field, this.currentValue);
    const result = fieldResult.errorType === 'configuration'
      || this.componentValidationResult?.valid !== false
      ? fieldResult
      : {
        valid: false,
        errorType: 'component' as const,
        message: this.componentValidationResult.message
          ?? `字段“${this.fieldId}”的组件状态无效。`
      };
    const shouldDisplayError = result.errorType === 'configuration'
      || result.errorType === 'component'
      || this.validationFeedbackActive;
    this.validationError = shouldDisplayError ? result.message : undefined;
    this.validationErrorType = result.errorType;
    if (
      result.errorType === 'configuration'
      && result.message
      && result.message !== this.lastLoggedValidationConfigurationError
    ) {
      console.error(new Error(result.message));
      this.lastLoggedValidationConfigurationError = result.message;
    }
    if (result.errorType !== 'configuration') {
      this.lastLoggedValidationConfigurationError = undefined;
    }
    return result.valid;
  }

  /** 当前字段是否声明了需要准备的组件数据。 */
  private hasComponentDataConfiguration(): boolean {
    return Object.prototype.hasOwnProperty.call(this.field, 'componentData')
      || Boolean(this.field.componentDataKey);
  }

  /** 解析组件数据调用表达式，并为每一个动态参数注册值订阅。 */
  private configureComponentData(): void {
    this.clearComponentDataParameterSubscriptions();
    this.componentDataAbortController?.abort();
    this.componentDataExpression = undefined;
    this.componentDataResolverParams = {};
    this.readyComponentDataParameterNames.clear();

    if (
      this.field.category !== 'basic'
      || !this.field.componentDataKey
      || Object.prototype.hasOwnProperty.call(this.field, 'componentData')
    ) {
      void this.prepareComponentData();
      return;
    }

    try {
      this.componentDataExpression = parseComponentDataExpression(
        this.field.componentDataKey
      );
    } catch (error) {
      this.setComponentDataConfigurationError(error);
      return;
    }

    const parameters = this.componentDataExpression.parameters;
    if (parameters.length === 0) {
      void this.prepareComponentData();
      return;
    }

    this.componentData = undefined;
    this.componentDataLoading = true;
    this.componentDataError = undefined;
    for (const parameter of parameters) {
      const sourceFieldId = this.resolveComponentDataParameterFieldId(
        parameter.fieldReference
      );
      if (!sourceFieldId) {
        this.clearComponentDataParameterSubscriptions();
        this.setComponentDataConfigurationError(
          new Error(
            `参数“${parameter.name}”的字段引用“${parameter.fieldReference}”无效。`
          )
        );
        return;
      }
      if (!this.formValueStore) {
        this.clearComponentDataParameterSubscriptions();
        this.setComponentDataConfigurationError(
          new Error('当前字段未连接到表单字段值存储。')
        );
        return;
      }
      this.componentDataParameterUnsubscribe.push(
        this.formValueStore.subscribe(
          sourceFieldId,
          value => this.updateComponentDataParameter(parameter.name, value),
          true
        )
      );
    }
  }

  /** 将动态参数字段引用转换为实际运行时字段标识。 */
  private resolveComponentDataParameterFieldId(fieldReference: string): string | undefined {
    if (isRelativeFieldReference(fieldReference)) {
      return resolveRelativeFieldId(this.fieldId, fieldReference);
    }
    return fieldReference.includes('.') ? fieldReference : undefined;
  }

  /** 接收参数源最新值，并在全部参数就绪后重新加载组件数据。 */
  private updateComponentDataParameter(name: string, value: unknown): void {
    this.componentDataResolverParams = {
      ...this.componentDataResolverParams,
      [name]: value
    };
    this.readyComponentDataParameterNames.add(name);
    if (
      this.readyComponentDataParameterNames.size
      === this.componentDataExpression?.parameters.length
    ) {
      void this.prepareComponentData();
    }
  }

  /** 记录组件数据表达式配置错误并停止实际组件渲染。 */
  private setComponentDataConfigurationError(error: unknown): void {
    this.componentDataAbortController?.abort();
    this.componentData = undefined;
    this.componentDataLoading = false;
    this.componentDataError = error instanceof Error ? error : new Error(String(error));
    console.error(
      `字段“${this.fieldId}”的 componentDataKey 配置无效：`,
      this.componentDataError
    );
  }

  /** 清理当前字段的全部组件数据参数订阅。 */
  private clearComponentDataParameterSubscriptions(): void {
    this.componentDataParameterUnsubscribe.forEach(cleanup => cleanup());
    this.componentDataParameterUnsubscribe = [];
  }

  /** 按字段显式数据、表单级管理器、全局管理器的优先级准备组件数据。 */
  private async prepareComponentData(): Promise<void> {
    this.componentDataAbortController?.abort();
    this.componentDataError = undefined;

    if (
      this.componentDataExpression
      && this.readyComponentDataParameterNames.size
        < this.componentDataExpression.parameters.length
    ) {
      this.componentData = undefined;
      this.componentDataLoading = true;
      return;
    }

    if (this.field.category !== 'basic' || !this.hasComponentDataConfiguration()) {
      this.componentData = undefined;
      this.componentDataLoading = false;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(this.field, 'componentData')) {
      if (this.field.componentDataKey) {
        console.warn(
          `字段“${this.fieldId}”同时配置了 componentData 和 componentDataKey；`
          + '将使用 componentData。'
        );
      }
      this.componentData = this.field.componentData;
      this.componentDataLoading = false;
      return;
    }

    const componentDataManager = this.componentDataManager ?? getGlobalComponentDataManager();
    const componentDataKey = this.componentDataExpression?.key;
    if (!componentDataManager || !componentDataKey) {
      this.componentData = undefined;
      this.componentDataLoading = false;
      this.componentDataError = new Error(
        `字段“${this.fieldId}”未找到 componentDataKey 对应的组件数据管理器。`
      );
      console.error(this.componentDataError);
      return;
    }

    const abortController = new AbortController();
    this.componentDataAbortController = abortController;
    this.componentDataLoading = true;
    try {
      const componentData = await componentDataManager.resolve(componentDataKey, {
        field: this.field,
        fieldId: this.fieldId,
        formKey: this.formKey,
        signal: abortController.signal
      }, this.componentDataResolverParams);
      if (abortController.signal.aborted) return;
      this.synchronizeCurrentValueFromStore();
      this.componentData = componentData;
      this.componentDataError = undefined;
    } catch (error) {
      if (abortController.signal.aborted) return;
      this.componentData = undefined;
      this.componentDataError = error instanceof Error
        ? error
        : new Error(String(error));
      console.error(`字段“${this.fieldId}”加载组件数据失败：`, this.componentDataError);
    } finally {
      if (!abortController.signal.aborted) this.componentDataLoading = false;
    }
  }

  /** 在组件数据就绪后读取字段存储，确保渲染器接收最新字段值。 */
  private synchronizeCurrentValueFromStore(): void {
    if (!this.formValueStore?.hasValue(this.fieldId)) return;
    this.currentValue = this.formValueStore.getValue(this.fieldId);
    this.validateCurrentValue();
  }

  /** 接收基础字段组件的内部校验结果并合并到字段校验状态。 */
  private handleComponentValidationChange = (
    result: ComponentValidationResult
  ): void => {
    this.componentValidationResult = result.valid
      ? undefined
      : {
        valid: false,
        message: result.message
      };
    this.validateCurrentValue();
  };

  /** 保存适配器宿主元素的引用。 */
  private setRendererHost = (host?: HTMLDivElement): void => {
    if (!host && this.rendererHost && this.activeRenderer) {
      this.activeRenderer.unmount(this.rendererHost);
      this.activeRenderer = undefined;
    }
    this.rendererHost = host;
  };

  /** 获取当前字段实际生效的渲染器。 */
  private getActiveRenderer(): BasicFieldRenderer {
    if (this.basicFieldRenderer === null) return defaultH5BasicFieldRenderer;
    return this.basicFieldRenderer
      ?? getGlobalBasicFieldRenderer()
      ?? defaultH5BasicFieldRenderer;
  }

  /** 在当前生效的基础字段渲染器中渲染或更新字段。 */
  private renderWithAdapter(): void {
    const renderer = this.getActiveRenderer();
    if (this.activeRenderer && this.activeRenderer !== renderer && this.rendererHost) {
      this.activeRenderer.unmount(this.rendererHost);
      this.activeRenderer = undefined;
    }
    if (!this.rendererHost || this.field.category !== 'basic' || this.componentDataLoading || this.componentDataError) return;

    this.activeRenderer = renderer;
    renderer.render(this.rendererHost, {
      field: this.field,
      fieldId: this.fieldId,
      value: this.currentValue,
      disabled: this.effectiveDisabled,
      componentData: this.componentData,
      endpointManager: this.endpointManager ?? getGlobalEndpointManager(),
      formKey: this.formKey,
      onChange: value => this.updateValue(value, 'onChange'),
      onValidationChange: this.handleComponentValidationChange
    });
  }

  /** 渲染基础字段的数据加载状态和稳定渲染宿主。 */
  private renderBasicField() {
    if (this.componentDataLoading) return <p class="component-data-status">正在加载组件数据…</p>;
    if (this.componentDataError) return <p class="component-data-status component-data-status--error">组件数据加载失败。</p>;
    return <div class="framework-renderer" ref={this.setRendererHost} />;
  }

  /** 按配置字段分类渲染内部编辑器。 */
  private renderEditor() {
    if (this.field.category === 'array') {
      return (
        <form-easy-array
          field={this.field}
          fieldId={this.fieldId}
          formKey={this.formKey}
          formInstanceId={this.formInstanceId}
          labelPosition={this.labelPosition}
          basicFieldRenderer={this.basicFieldRenderer}
          componentDataManager={this.componentDataManager}
          endpointManager={this.endpointManager}
          value={this.currentValue}
          eventCenter={this.eventCenter}
          formValueStore={this.formValueStore}
          fieldDefinitions={this.fieldDefinitions}
          renderDepth={this.renderDepth}
          maxRenderDepth={this.maxRenderDepth}
          disabled={this.effectiveDisabled}
          onValueChange={this.onNestedValueChange}
        />
      );
    }
    if (this.field.category === 'object') {
      return (
        <form-easy-object
          fields={this.field.fields ?? []}
          fieldId={this.fieldId}
          formKey={this.formKey}
          formInstanceId={this.formInstanceId}
          labelPosition={this.labelPosition}
          basicFieldRenderer={this.basicFieldRenderer}
          componentDataManager={this.componentDataManager}
          endpointManager={this.endpointManager}
          value={this.currentValue}
          eventCenter={this.eventCenter}
          formValueStore={this.formValueStore}
          fieldDefinitions={this.fieldDefinitions}
          renderDepth={this.renderDepth}
          maxRenderDepth={this.maxRenderDepth}
          disabled={this.effectiveDisabled}
          onValueChange={this.onNestedValueChange}
        />
      );
    }
    if (this.field.category === 'record') {
      return (
        <form-easy-record
          ref={(element?: typeof this.recordElement) => {
            this.recordElement = element;
          }}
          field={this.field}
          fieldId={this.fieldId}
          formKey={this.formKey}
          formInstanceId={this.formInstanceId}
          labelPosition={this.labelPosition}
          basicFieldRenderer={this.basicFieldRenderer}
          componentDataManager={this.componentDataManager}
          endpointManager={this.endpointManager}
          value={this.currentValue}
          eventCenter={this.eventCenter}
          formValueStore={this.formValueStore}
          fieldDefinitions={this.fieldDefinitions}
          renderDepth={this.renderDepth}
          maxRenderDepth={this.maxRenderDepth}
          disabled={this.effectiveDisabled}
          onValueChange={this.onNestedValueChange}
        />
      );
    }
    return this.renderBasicField();
  }

  /** 派发展示元素上匹配的用户事件。返回 false 表示默认行为被取消。 */
  private dispatchAffixEvents(
    bindings: RenderedFieldAffixEvent[] | undefined,
    nativeEvent: FieldAffixNativeEvent,
    slot: FieldAffixSlot,
    index: number,
    domEvent: Event
  ): boolean {
    const matched = (bindings ?? []).filter(binding => binding.event === nativeEvent);
    if (matched.length === 0) return true;
    const allowed = matched.every(binding => this.eventCenter.dispatchUserEvent({
      name: binding.name,
      formKey: this.formKey,
      ...(this.formInstanceId === undefined ? {} : { formInstanceId: this.formInstanceId }),
      source: {
        type: 'affix',
        fieldId: this.fieldId,
        slot,
        index,
        event: nativeEvent
      },
      ...(Object.prototype.hasOwnProperty.call(binding, 'payload')
        ? { payload: binding.payload }
        : {})
    }) !== false);
    if (!allowed) domEvent.preventDefault();
    return allowed;
  }

  /** 为展示元素挂上已配置的原生事件，并保留链接导航和图片预览。 */
  private createAffixEventHandlers(
    item: RenderedFieldAffix,
    slot: FieldAffixSlot,
    index: number
  ): Record<string, (event: MouseEvent) => void> {
    const handlers: Record<string, (event: MouseEvent) => void> = {};
    fieldAffixNativeEvents.forEach(nativeEvent => {
      const bindings = (item.events ?? []).filter(binding => binding.event === nativeEvent);
      const opensPreview = item.type === 'image' && nativeEvent === 'click';
      const navigates = item.type === 'link' && nativeEvent === 'click' && Boolean(item.href);
      if (bindings.length === 0 && !opensPreview && !navigates) return;
      handlers[affixNativeEventProp[nativeEvent]] = (event: MouseEvent) => {
        if (navigates && isModifiedAffixClick(event)) return;
        if (navigates) event.preventDefault();
        const allowed = this.dispatchAffixEvents(bindings, nativeEvent, slot, index, event);
        if (!allowed) return;
        if (opensPreview && item.type === 'image') {
          this.openAffixPreview(item.src, item.alt, event);
        }
        if (item.type !== 'link' || !item.href || nativeEvent !== 'click') return;
        if (item.target === '_blank') {
          window.open(item.href, '_blank', 'noopener,noreferrer');
          return;
        }
        window.location.assign(item.href);
      };
    });
    return handlers;
  }

  /** 在页面根节点打开展示图片，避免被表单内部的定位上下文截断。 */
  private openAffixPreview = (src: string, alt: string, event: MouseEvent): void => {
    this.closeAffixPreview();
    this.previewOpener = event.currentTarget instanceof HTMLElement
      ? event.currentTarget
      : undefined;
    this.ensureAffixPreviewStyle();
    const preview = document.createElement('div');
    preview.className = 'form-easy-affix-preview';
    preview.setAttribute('role', 'dialog');
    preview.setAttribute('aria-modal', 'true');
    preview.setAttribute('aria-label', '查看图片');
    preview.addEventListener('click', clickEvent => {
      if (clickEvent.target === preview) this.closeAffixPreview();
    });
    preview.addEventListener('keydown', keyEvent => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.stopPropagation();
      this.closeAffixPreview();
    });

    const closeButton = document.createElement('button');
    closeButton.className = 'form-easy-affix-preview-close';
    closeButton.type = 'button';
    closeButton.textContent = '关闭';
    closeButton.addEventListener('click', () => this.closeAffixPreview());

    const image = document.createElement('img');
    image.src = src;
    image.alt = alt;
    preview.append(closeButton, image);
    document.body.append(preview);
    this.previewRoot = preview;
    closeButton.focus();
  };

  /** 关闭页面级大图，并把焦点还给缩略图。 */
  private closeAffixPreview = (): void => {
    const opener = this.previewOpener;
    this.previewRoot?.remove();
    this.previewRoot = undefined;
    this.previewOpener = undefined;
    opener?.focus();
  };

  /** 为大图蒙层注入一次页面级样式。Shadow DOM 样式无法作用到 body 上的节点。 */
  private ensureAffixPreviewStyle(): void {
    if (document.getElementById('form-easy-affix-preview-style')) return;
    const style = document.createElement('style');
    style.id = 'form-easy-affix-preview-style';
    style.textContent = `
      .form-easy-affix-preview {
        position: fixed;
        z-index: 10000;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: rgb(15 23 42 / 72%);
      }
      .form-easy-affix-preview img {
        max-width: 90vw;
        max-height: 90vh;
        object-fit: contain;
      }
      .form-easy-affix-preview-close {
        position: absolute;
        top: 16px;
        right: 16px;
        min-height: 32px;
        padding: 6px 12px;
        border: 0;
        border-radius: 999px;
        color: #0f172a;
        background: #fff;
        cursor: pointer;
      }
    `;
    document.head.append(style);
  }

  /** 记录加载失败的展示图片，改为显示替代文本。 */
  private markAffixImageBroken = (imageId: string): void => {
    if (this.brokenAffixImages.includes(imageId)) return;
    this.brokenAffixImages = [...this.brokenAffixImages, imageId];
  };

  /** 渲染一个展示位中的全部元素。 */
  private renderAffixGroup(slot: FieldAffixSlot, items: RenderedFieldAffix[]) {
    if (items.length === 0) return null;
    return (
      <span class={`field-affixes field-affixes--${fieldAffixSide(slot)}`}>
        {items.map((item, index) => this.renderAffix(slot, item, index))}
      </span>
    );
  }

  /** 渲染文本、链接、图片或图标。 */
  private renderAffix(slot: FieldAffixSlot, item: RenderedFieldAffix, index: number) {
    const part = fieldAffixPart(slot);
    const interactive = Boolean(item.events?.length);
    const eventHandlers = this.createAffixEventHandlers(item, slot, index);
    const interactiveClass = interactive ? ' field-affix--interactive' : '';
    if (item.type === 'text') {
      return (
        <span
          class={`field-affix field-affix-text${interactiveClass}`}
          part={part}
          {...eventHandlers}
        >
          {item.text}
        </span>
      );
    }
    if (item.type === 'icon') {
      return (
        <img
          class={`field-affix field-affix-icon${interactiveClass}`}
          part={part}
          src={item.src}
          alt={item.alt ?? ''}
          aria-hidden={item.alt ? undefined : 'true'}
          {...eventHandlers}
        />
      );
    }
    if (item.type === 'image') {
      const imageId = `${slot}:${index}:${item.src}`;
      if (this.brokenAffixImages.includes(imageId)) {
        return (
          <span
            class={`field-affix field-affix-text${interactiveClass}`}
            part={part}
            {...eventHandlers}
          >
            {item.alt}
          </span>
        );
      }
      return (
        <button
          class={`field-affix field-affix-image field-affix-image--${fieldAffixSide(slot)}`}
          part={part}
          type="button"
          aria-label={`查看图片：${item.alt}`}
          {...eventHandlers}
        >
          <img
            src={item.src}
            alt={item.alt}
            onError={() => this.markAffixImageBroken(imageId)}
          />
        </button>
      );
    }
    if (!item.href) {
      return (
        <button
          class={`field-affix field-affix-link${interactiveClass}`}
          part={part}
          type="button"
          {...eventHandlers}
        >
          {item.text}
        </button>
      );
    }
    return (
      <a
        class={`field-affix field-affix-link${interactiveClass}`}
        part={part}
        href={item.href}
        target={item.target}
        rel={item.target === '_blank' ? 'noopener noreferrer' : undefined}
        {...eventHandlers}
      >
        {item.text}
      </a>
    );
  }

  /** 返回兼容旧 hint 字符串后的提示配置。 */
  private get fieldHints(): FormFieldHint[] {
    const hints = this.field.hints ?? [];
    if (!this.field.hint || hints.some(hint => hint.position === 'belowLabel')) {
      return hints;
    }
    return [
      { position: 'belowLabel', trigger: 'static', content: this.field.hint },
      ...hints
    ];
  }

  /** 切换 click 提示；hover 提示使用 CSS 和 focus 状态控制。 */
  private toggleHint = (position: FormFieldHintPosition): void => {
    this.activeHintPosition = this.activeHintPosition === position
      ? undefined
      : position;
  };

  /** 设置 label/control 当前激活的 hover 提示位置。 */
  private setHoveredHint = (position: FormFieldHintPosition): void => {
    this.hoveredHintPosition = position;
  };

  /** 清除 label/control 当前激活的 hover 提示位置。 */
  private clearHoveredHint = (position: FormFieldHintPosition): void => {
    if (this.hoveredHintPosition === position) this.hoveredHintPosition = undefined;
  };

  /** 判断指定位置的提示当前是否应该显示。 */
  private isHintOpen(position: FormFieldHintPosition): boolean {
    return this.activeHintPosition === position
      || this.hoveredHintPosition === position
      || this.focusedHintPosition === position;
  }

  /**
   * 把可交互提示放到浏览器顶层渲染。
   *
   * 表单字段区域会横向滚动，滚动容器会裁掉超出边缘的浮层；
   * 支持 Popover API 时提示进入顶层，按锚点位置计算坐标，不再受任何滚动或裁剪容器影响。
   * 不支持时保留原来的 CSS 定位。
   */
  private syncHintLayers(): void {
    let anyOpen = false;
    this.hintLayers.forEach((layer, position) => {
      if (!layer.isConnected || typeof layer.showPopover !== 'function') return;
      const open = this.isHintOpen(position);
      const showing = layer.matches(':popover-open');
      if (open && !showing) layer.showPopover();
      if (!open && showing) layer.hidePopover();
      if (!open) return;
      this.positionHintLayer(layer, position);
      anyOpen = true;
    });
    this.setHintLayerTracking(anyOpen);
  }

  /** 按锚点（提示触发区域）计算顶层提示的视口坐标，并限制在视口内。 */
  private positionHintLayer(layer: HTMLElement, position: FormFieldHintPosition): void {
    const anchor = layer.parentElement?.getBoundingClientRect();
    if (!anchor) return;
    const gap = 6;
    const viewportMargin = 8;
    const { width, height } = layer.getBoundingClientRect();
    const above = position === 'aboveLabel' || position === 'aboveControl';
    const top = above ? anchor.top - gap - height : anchor.bottom + gap;
    const maxLeft = Math.max(viewportMargin, window.innerWidth - width - viewportMargin);
    layer.style.top = `${Math.max(viewportMargin, top)}px`;
    layer.style.left = `${Math.min(Math.max(viewportMargin, anchor.left), maxLeft)}px`;
  }

  /** 重新计算全部已打开提示的位置。 */
  private repositionHintLayers = (): void => {
    this.hintLayers.forEach((layer, position) => {
      if (layer.isConnected && layer.matches(':popover-open')) {
        this.positionHintLayer(layer, position);
      }
    });
  };

  /** 有提示打开时跟随页面滚动和窗口尺寸变化更新位置。 */
  private setHintLayerTracking(enabled: boolean): void {
    if (enabled === this.hintLayerTracking) return;
    this.hintLayerTracking = enabled;
    const method = enabled ? 'addEventListener' : 'removeEventListener';
    window[method]('scroll', this.repositionHintLayers, true);
    window[method]('resize', this.repositionHintLayers);
  }

  /** 找到指定目标区域当前应该激活的 hover 提示。 */
  private getHoverHintPosition(
    target: 'label' | 'control'
  ): FormFieldHintPosition | undefined {
    const positions = target === 'label'
      ? ['aboveLabel', 'belowLabel'] as const
      : ['aboveControl', 'belowControl'] as const;
    return positions.find(position => this.fieldHints.some(hint => (
      hint.position === position && hint.trigger === 'hover'
    )));
  }

  /** 渲染字段辅助提示节点。 */
  private renderHints(position: FormFieldHintPosition): unknown {
    const hint = this.fieldHints.find(item => item.position === position);
    if (!hint || !hint.content.trim()) return null;
    const hintId = `${this.fieldId}-hint-${position}`;
    const interactive = hint.trigger !== 'static';
    // hover 只在实际悬停或 focus 时由 CSS 打开，不能在初始渲染时直接显示。
    const opened = hint.trigger === 'static' || this.isHintOpen(position);
    // hover 直接由 label/control 区域响应；只有 click 需要独立触发节点，
    // 避免把控件本身的点击行为改成提示开关。
    const trigger = hint.trigger === 'click' ? (
      <button
        class="field-hint-trigger field-hint-trigger--button"
        type="button"
        aria-describedby={hintId}
        aria-expanded={String(this.activeHintPosition === position)}
        onClick={() => this.toggleHint(position)}
      >
        <span aria-hidden="true">?</span>
      </button>
    ) : null;
    return (
      <span
        class={{
          'field-hint': true,
          'field-hint--interactive': interactive,
          [`field-hint--${position}`]: true,
          'field-hint--open': opened
        }}
        onFocusin={interactive ? () => { this.focusedHintPosition = position; } : undefined}
        onFocusout={interactive ? () => {
          if (this.focusedHintPosition === position) this.focusedHintPosition = undefined;
        } : undefined}
      >
        {trigger}
        <span
          id={hintId}
          class="field-hint-content"
          role="tooltip"
          {...(interactive && supportsPopover() ? { popover: 'manual' } : {})}
          ref={(element?: HTMLElement) => {
            if (element && interactive) this.hintLayers.set(position, element);
            else this.hintLayers.delete(position);
          }}
        >
          {hint.content}
        </span>
      </span>
    );
  }

  /** 渲染字段名称和编辑器。 */
  render() {
    if (!this.visible) return null;
    if (this.renderDepth > this.maxRenderDepth) {
      return (
        <p
          class="component-data-status component-data-status--error"
          role="alert"
        >
          字段嵌套层级超过最大限制 {this.maxRenderDepth}。
        </p>
      );
    }
    const hasName = typeof this.field.name === 'string'
      && this.field.name.trim().length > 0;
    const hasHint = this.fieldHints.length > 0;
    const affixes = readFieldAffixes(this.field);
    const hasLabelAffix = affixes.labelBefore.length > 0 || affixes.labelAfter.length > 0;
    const metadataClass = hasName || hasHint || hasLabelAffix || this.field.optional === true
      ? ''
      : ' field--editor-only';
    const optionalClass = this.field.optional === true
      ? this.outputPresent
        ? ' field--optional-present'
        : ' field--optional-omitted'
      : '';
    const tallField = isTallFieldCategory(this.field.category);
    const labelHoverHint = this.fieldHints.some(hint =>
      hint.trigger === 'hover'
      && (hint.position === 'aboveLabel' || hint.position === 'belowLabel')
    );
    const label = (hasName || hasLabelAffix || this.field.optional === true) && (
      <div
        class="field-label"
        tabIndex={labelHoverHint ? 0 : undefined}
        onMouseEnter={labelHoverHint ? () => {
          const position = this.getHoverHintPosition('label');
          if (position) this.setHoveredHint(position);
        } : undefined}
        onMouseLeave={labelHoverHint ? () => {
          const position = this.getHoverHintPosition('label');
          if (position) this.clearHoveredHint(position);
        } : undefined}
        onFocus={() => {
          const position = this.getHoverHintPosition('label');
          if (position) this.setHoveredHint(position);
        }}
        onBlur={() => {
          const position = this.getHoverHintPosition('label');
          if (position) this.clearHoveredHint(position);
        }}
      >
            {(hasName || hasLabelAffix) && (
              <div class="field-label-main">
                {this.renderAffixGroup('labelBefore', affixes.labelBefore)}
                {hasName && (
                  <span class="field-label-text">
                    {this.field.name}
                    {this.field.required && <span class="required"> *</span>}
                  </span>
                )}
                {this.renderAffixGroup('labelAfter', affixes.labelAfter)}
              </div>
            )}
            {this.field.optional === true && (
              <button
                class="field-presence-toggle"
                type="button"
                aria-pressed={String(this.outputPresent)}
                disabled={this.effectiveDisabled}
                title={this.outputPresent ? '从结果对象中移除该字段' : '在结果对象中设置该字段'}
                onClick={this.toggleOutputPresence}
              >
                <span aria-hidden="true" />
                {this.outputPresent ? '已设置' : '未设置'}
              </button>
            )}
      </div>
    );
    const belowLabelHints = hasHint && this.renderHints('belowLabel');
    const aboveLabelHints = hasHint && this.renderHints('aboveLabel');
    const aboveControlHints = hasHint && this.renderHints('aboveControl');
    const belowControlHints = hasHint && this.renderHints('belowControl');

    return (
      <section
        class={`field field--${this.labelPosition}${tallField ? ' field--tall' : ''}${metadataClass}${optionalClass}`}
        part="field"
      >
        {tallField && (label || aboveLabelHints || belowLabelHints) ? (
          <div class="field-meta">
            {aboveLabelHints}
            {label}
            {belowLabelHints}
          </div>
        ) : null}
        {!tallField && aboveLabelHints}
        {!tallField && label}
        {!tallField && belowLabelHints}
        {this.outputPresent && (
          <div
            class="editor"
            onFocusout={this.activateValidationFeedback}
            onMouseEnter={() => {
              const position = this.getHoverHintPosition('control');
              if (position) this.setHoveredHint(position);
            }}
            onMouseLeave={() => {
              const position = this.getHoverHintPosition('control');
              if (position) this.clearHoveredHint(position);
            }}
          >
            {aboveControlHints}
            <div class="editor-line">
              {this.renderAffixGroup('controlBefore', affixes.controlBefore)}
              <div class="editor-control">
                {this.renderEditor()}
              </div>
              {this.renderAffixGroup('controlAfter', affixes.controlAfter)}
            </div>
            {belowControlHints}
            {this.validationError && (
              <p
                class={{
                  'validation-error': true,
                  'validation-error--configuration': this.validationErrorType === 'configuration'
                }}
                role="alert"
              >
                {this.validationError}
              </p>
            )}
          </div>
        )}
      </section>
    );
  }
}
