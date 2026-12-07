import {
  Component,
  Event,
  EventEmitter,
  h,
  Listen,
  Prop,
  State,
  Watch
} from '@stencil/core';
import { globalEventCenter, type EventCenter } from '../../managers/event-center';
import type { ComponentDataManager } from '../../managers/component-data-manager';
import type { EndpointManager } from '../../managers/endpoint-manager';
import type { FormValueStore } from '../../managers/form-value-store';
import {
  resolveFormFieldNode,
  type FormFieldDefinitions
} from '../../form-field-definition-resolver';
import type { BasicFieldRenderer } from '../../renderers/basic-field-renderer';
import type {
  FieldVisibilityChangeDetail,
  FormField,
  FormFieldNode,
  LabelPosition
} from '../../types';


/** 将对象字段渲染为不含独立表单键和名称的嵌套表单。 */
@Component({ tag: 'form-easy-object', styleUrl: 'form-easy-object.css' })
export class FormEasyObject {
  /** 子字段定义列表。 */
  @Prop() fields: FormFieldNode[] = [];
  /** 当前对象字段的标识前缀。 */
  @Prop() fieldId!: string;
  /** 所属表单的键。 */
  @Prop() formKey!: string;

  /** 标识用户事件所属的运行时表单实例。 */
  @Prop() formInstanceId?: symbol;
  /** 字段标签相对于编辑器的位置。 */
  @Prop() labelPosition: LabelPosition = 'left';
  /** 当前表单指定的基础字段渲染器。 */
  @Prop() basicFieldRenderer?: BasicFieldRenderer | null;
  /** 当前表单覆盖全局配置的组件数据管理器。 */
  @Prop() componentDataManager?: ComponentDataManager;
  /** 当前表单覆盖全局配置的异步服务端点管理器。 */
  @Prop() endpointManager?: EndpointManager;
  /** 当前对象值。 */
  @Prop() value: unknown;
  /** 共享事件路由器。 */
  @Prop() eventCenter: EventCenter = globalEventCenter;
  /** 当前表单共享的字段值存储。 */
  @Prop() formValueStore?: FormValueStore;
  /** 当前表单中可通过 $ref 使用的可复用字段定义。 */
  @Prop() fieldDefinitions: FormFieldDefinitions = {};
  /** 当前对象字段在表单结构中的实际渲染深度。 */
  @Prop() renderDepth = 0;
  /** 表单允许渲染的最大嵌套深度。 */
  @Prop() maxRenderDepth = 32;
  /** 是否禁用嵌套字段编辑。 */
  @Prop() disabled = false;
  /** 子字段变更后触发完整的嵌套对象。 */
  @Event() valueChange!: EventEmitter<Record<string, unknown>>;
  /** 本地维护的嵌套对象；null 表示对象尚未创建。 */
  @State() private objectValue: Record<string, unknown> | null = null;
  /** 对象内容是否处于展开状态。 */
  @State() private expanded = true;
  /** 当前对象直接子字段的可见状态。 */
  @State() private childFieldVisibility: Record<string, boolean> = {};
  /** 标记对象在本轮渲染完成后是否需要发布子字段初始化事件。 */
  private shouldPublishInitialFieldValues = false;
  /** 子字段原位更新后触发渲染，不替换对象引用。 */
  @State() private valueRevision = 0;

  /** 初始化本地对象值。 */
  componentWillLoad(): void {
    this.objectValue = this.normalizeObjectValue(this.value);
  }

  /** 全部初始子字段挂载后发布当前值，确保同级绑定完成首屏同步。 */
  componentDidLoad(): void {
    this.publishInitialFieldValues();
  }

  /** 延迟到新增子字段完成挂载后发布其初始化值。 */
  componentDidRender(): void {
    if (!this.shouldPublishInitialFieldValues) return;
    this.shouldPublishInitialFieldValues = false;
    this.publishInitialFieldValues();
  }

  /** 外部值变化后同步本地对象；undefined 按 null 处理。 */
  @Watch('value')
  syncExternalValue(newValue: unknown): void {
    this.objectValue = this.normalizeObjectValue(newValue);
    this.shouldPublishInitialFieldValues = this.objectValue !== null;
  }

  /** 点击占位按钮后，使用子字段默认值创建对象。 */
  private initializeObject = (): void => {
    if (this.disabled) return;
    this.expanded = true;
    const initialValue = Object.fromEntries(
      this.resolvedFields
        .filter(field => field.key)
        .filter(field => field.optional !== true)
        .map(field => [field.key!, this.createFieldInitialValue(field)])
    );
    this.objectValue = initialValue;
    this.shouldPublishInitialFieldValues = true;
    this.valueChange.emit(initialValue);
  }

  /** 切换对象内容的展开状态。 */
  private toggleExpanded = (): void => {
    this.expanded = !this.expanded;
  };

  /**
   * 记录直接子字段的可见状态，用于展示准确的对象字段摘要。
   * 嵌套后代字段的事件会继续冒泡到根表单，但不会计入本对象的直接字段数。
   */
  @Listen('fieldVisibilityChange')
  handleChildFieldVisibilityChange(
    event: CustomEvent<FieldVisibilityChangeDetail>
  ): void {
    const detail = event.detail;
    if (!this.isDirectChildFieldId(detail.fieldId)) return;
    const nextVisibility = { ...this.childFieldVisibility };
    if (detail.connected) {
      nextVisibility[detail.fieldId] = detail.visible;
    } else {
      delete nextVisibility[detail.fieldId];
    }
    this.childFieldVisibility = nextVisibility;
  }

  /** 判断字段标识是否属于当前对象的直接子字段。 */
  private isDirectChildFieldId(fieldId: string): boolean {
    return this.renderedFields.some(
      field => `${this.fieldId}.${field.key}` === fieldId
    );
  }

  /** 为当前对象的直接子字段发布 onChange 初始化事件。 */
  private publishInitialFieldValues(): void {
    if (!this.objectValue) return;
    this.resolvedFields.forEach(field => {
      if (!field.key) return;
      this.eventCenter.publish(
        `${this.fieldId}.${field.key}`,
        'onChange',
        this.objectValue?.[field.key] ?? null
      );
    });
  }

  /** 根据 schema 键更新嵌套子字段。 */
  private changeField = (
    field: FormField,
    event: CustomEvent<unknown>
  ): void => {
    event.stopPropagation();
    if (!this.objectValue) this.objectValue = {};
    this.objectValue[field.key!] = event.detail;
    this.valueRevision += 1;
    this.valueChange.emit(this.objectValue);
  };

  /** 将传入值规范化为可编辑对象或未创建状态。 */
  private normalizeObjectValue(value: unknown): Record<string, unknown> | null {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>) }
      : null;
  }

  /** 获取对象创建时单个子字段的初始值。 */
  private createFieldInitialValue(field: FormField): unknown {
    return Object.prototype.hasOwnProperty.call(field, 'defaultValue')
      ? this.cloneValue(field.defaultValue)
      : null;
  }

  /** 深复制默认值，避免不同对象实例共享可变数据。 */
  private cloneValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(item => this.cloneValue(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, item]) => [
          key,
          this.cloneValue(item)
        ])
      );
    }
    return value;
  }

  /** 获取当前对象字段中能够成功解析的全部直接子字段。 */
  private get resolvedFields(): FormField[] {
    return this.fields.flatMap(fieldNode => {
      const field = resolveFormFieldNode(fieldNode, this.fieldDefinitions);
      return field ? [field] : [];
    });
  }

  /** 获取拥有有效 key、会实际创建字段组件的直接子字段。 */
  private get renderedFields(): Array<FormField & { key: string }> {
    return this.resolvedFields.filter(
      (field): field is FormField & { key: string } => Boolean(field.key)
    );
  }

  /** 渲染尚未创建对象时使用的编辑按钮。 */
  private renderPlaceholder() {
    const label = '创建并编辑对象';
    return (
      <button
        class="object-placeholder"
        type="button"
        disabled={this.disabled}
        title={label}
        aria-label={label}
        onClick={this.initializeObject}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
        </svg>
      </button>
    );
  }

  /** 渲染嵌套对象中的全部字段。 */
  render() {
    if (this.objectValue === null) return this.renderPlaceholder();
    const objectValue = this.objectValue;
    const renderedFields = this.renderedFields;
    const visibleFieldCount = renderedFields.filter(field =>
      this.childFieldVisibility[`${this.fieldId}.${field.key}`] !== false
    ).length;
    const fieldCountSummary = visibleFieldCount === renderedFields.length
      ? `共 ${renderedFields.length} 个字段`
      : `${visibleFieldCount} 个可见字段 / 共 ${renderedFields.length} 个字段`;

    return (
      <div class="object" part="object">
        <div class="object-toolbar">
          <button
            class="object-toggle"
            type="button"
            aria-expanded={String(this.expanded)}
            aria-label={this.expanded ? '收起对象内容' : '展开对象内容'}
            title={this.expanded ? '收起对象内容' : '展开对象内容'}
            onClick={this.toggleExpanded}
          >
            <svg
              class={{ 'object-toggle-icon': true, 'is-expanded': this.expanded }}
              aria-hidden="true"
              viewBox="0 0 20 20"
            >
              <path d="m7 5 5 5-5 5" />
            </svg>
            <span>{fieldCountSummary}</span>
          </button>
        </div>
        <div class="object-content" hidden={!this.expanded}>
          {renderedFields.map(field => (
            <form-easy-field
              field={field}
              fieldId={`${this.fieldId}.${field.key}`}
              formKey={this.formKey}
              formInstanceId={this.formInstanceId}
              labelPosition={this.labelPosition}
              basicFieldRenderer={this.basicFieldRenderer}
              componentDataManager={this.componentDataManager}
              endpointManager={this.endpointManager}
              value={objectValue[field.key]}
              valuePresent={Object.prototype.hasOwnProperty.call(
                objectValue,
                field.key
              )}
              eventCenter={this.eventCenter}
              formValueStore={this.formValueStore}
              fieldDefinitions={this.fieldDefinitions}
              renderDepth={this.renderDepth + 1}
              maxRenderDepth={this.maxRenderDepth}
              parentDisabled={this.disabled}
              onValueChange={(event: CustomEvent<unknown>) =>
                this.changeField(field, event)
              }
            />
          ))}
        </div>
      </div>
    );
  }
}
