import { Component, Event, EventEmitter, h, Prop, State, Watch } from '@stencil/core';
import { globalEventCenter, type EventCenter } from '../../managers/event-center';
import type { ComponentDataManager } from '../../managers/component-data-manager';
import type { EndpointManager } from '../../managers/endpoint-manager';
import type { FormValueStore } from '../../managers/form-value-store';
import { omitFieldAffixes } from '../../field-affix';
import {
  resolveFormFieldNode,
  type FormFieldDefinitions
} from '../../form-field-definition-resolver';
import type { BasicFieldRenderer } from '../../renderers/basic-field-renderer';
import type { FormField, LabelPosition } from '../../types';


/** 为数组字段提供添加、删除和排序功能。 */
@Component({ tag: 'form-easy-array', styleUrl: 'form-easy-array.css' })
export class FormEasyArray {
  /** 数组字段定义。 */
  @Prop() field!: FormField;
  /** 数组字段的唯一标识。 */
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
  /** 当前数组值。 */
  @Prop() value: unknown;
  /** 共享事件路由器。 */
  @Prop() eventCenter: EventCenter = globalEventCenter;
  /** 当前表单共享的字段值存储。 */
  @Prop() formValueStore?: FormValueStore;
  /** 当前表单中可通过 $ref 使用的可复用字段定义。 */
  @Prop() fieldDefinitions: FormFieldDefinitions = {};
  /** 当前数组字段在表单结构中的实际渲染深度。 */
  @Prop() renderDepth = 0;
  /** 表单允许渲染的最大嵌套深度。 */
  @Prop() maxRenderDepth = 32;
  /** 是否禁用数组修改。 */
  @Prop() disabled = false;
  /** 数组变更后触发新的数组值。 */
  @Event() valueChange!: EventEmitter<unknown[]>;
  /** 本地维护的数组项。 */
  @State() private items: unknown[] = [];
  /** 数组内容是否处于展开状态。 */
  @State() private expanded = true;
  /** 当前处于收起状态的数组项索引。 */
  @State() private collapsedItemIndexes: number[] = [];
  /** 标记数组在本轮渲染完成后是否需要发布元素初始化事件。 */
  private shouldPublishInitialItemValues = false;
  /** 元素原位更新后触发渲染，不替换数组引用。 */
  @State() private valueRevision = 0;

  /** 初始化可编辑的数组项列表。 */
  componentWillLoad(): void {
    this.items = this.normalizeArrayValue(this.value);
  }

  /** 全部初始数组元素挂载后发布当前值。 */
  componentDidLoad(): void {
    this.publishInitialItemValues();
  }

  /** 延迟到数组元素完成结构变更或外部同步后发布当前值。 */
  componentDidRender(): void {
    if (!this.shouldPublishInitialItemValues) return;
    this.shouldPublishInitialItemValues = false;
    this.publishInitialItemValues();
  }

  /** 外部值变化后同步本地数组，确保预设值和绑定赋值能够刷新元素。 */
  @Watch('value')
  syncExternalValue(newValue: unknown): void {
    this.items = this.normalizeArrayValue(newValue);
    this.collapsedItemIndexes = this.collapsedItemIndexes.filter(
      index => index < this.items.length
    );
    this.shouldPublishInitialItemValues = true;
  }

  /** 添加一个空数组元素。 */
  private addItem = (): void => {
    this.expanded = true;
    this.items = [...this.items, this.defaultElementValue()];
    this.shouldPublishInitialItemValues = true;
    this.valueChange.emit(this.items);
  };

  /** 切换数组内容的展开状态。 */
  private toggleExpanded = (): void => {
    this.expanded = !this.expanded;
  };

  /** 判断指定数组项是否处于展开状态。 */
  private isItemExpanded(index: number): boolean {
    return !this.collapsedItemIndexes.includes(index);
  }

  /** 切换指定数组项的展开状态。 */
  private toggleItemExpanded = (index: number): void => {
    if (this.isItemExpanded(index)) {
      this.collapsedItemIndexes = [...this.collapsedItemIndexes, index];
      return;
    }
    this.collapsedItemIndexes = this.collapsedItemIndexes.filter(
      itemIndex => itemIndex !== index
    );
  };

  /** 判断当前是否所有数组项均已展开。 */
  private areAllItemsExpanded(): boolean {
    return this.items.every((_, index) => this.isItemExpanded(index));
  }

  /** 统一展开或收起当前数组的所有项。 */
  private toggleAllItemsExpanded = (): void => {
    const shouldExpand = !this.areAllItemsExpanded();
    this.expanded = true;
    this.collapsedItemIndexes = shouldExpand
      ? []
      : this.items.map((_, index) => index);
  };

  /** 根据索引删除一个数组元素。 */
  private removeItem = (index: number): void => {
    this.items = this.items.filter((_, itemIndex) => itemIndex !== index);
    this.collapsedItemIndexes = this.collapsedItemIndexes
      .filter(itemIndex => itemIndex !== index)
      .map(itemIndex => (itemIndex > index ? itemIndex - 1 : itemIndex));
    this.shouldPublishInitialItemValues = true;
    this.valueChange.emit(this.items);
  };

  /** 交换相邻数组项及其展开状态。 */
  private moveItem(index: number, direction: -1 | 1): void {
    const targetIndex = index + direction;
    if (this.disabled || index < 0 || index >= this.items.length
      || targetIndex < 0 || targetIndex >= this.items.length) return;

    const items = [...this.items];
    items[index] = this.items[targetIndex];
    items[targetIndex] = this.items[index];
    this.items = items;
    this.collapsedItemIndexes = this.collapsedItemIndexes.map(itemIndex => {
      if (itemIndex === index) return targetIndex;
      if (itemIndex === targetIndex) return index;
      return itemIndex;
    });
    this.shouldPublishInitialItemValues = true;
    this.valueChange.emit(items);
  }

  /** 为当前数组的直接元素发布 onChange 初始化事件。 */
  private publishInitialItemValues(): void {
    this.items.forEach((item, index) => {
      this.eventCenter.publish(`${this.fieldId}[${index}]`, 'onChange', item);
    });
  }
  /** 嵌套渲染器变更后替换对应元素。 */
  private changeItem = (index: number, event: CustomEvent<unknown>): void => {
    event.stopPropagation();
    this.items[index] = event.detail;
    this.valueRevision += 1;
    this.valueChange.emit(this.items);
  };

  /** 将传入值规范化为独立的数组实例；非数组值按空数组处理。 */
  private normalizeArrayValue(value: unknown): unknown[] {
    return Array.isArray(value) ? [...value] : [];
  }

  /** 返回适合元素分类的空值。 */
  private defaultElementValue(): unknown {
    if (!this.field.element) return '';
    const element = resolveFormFieldNode(
      this.field.element,
      this.fieldDefinitions
    );
    if (element?.category === 'array') return [];
    if (element?.category === 'object') return {};
    if (element?.category === 'record') return null;
    return element?.dataType === 'boolean' ? false : '';
  }

  /** 渲染数组项和编辑操作。 */
  render() {
    const elementNode = this.field.element;
    if (!elementNode) return <p class="error">数组字段缺少元素定义。</p>;
    const resolvedElement = resolveFormFieldNode(elementNode, this.fieldDefinitions);
    if (!resolvedElement) {
      return <p class="error">数组元素引用的字段定义不存在。</p>;
    }
    const element = omitFieldAffixes(resolvedElement);
    const allItemsExpanded = this.areAllItemsExpanded();

    return (
      <div class="array" part="array">
        <div class="array-toolbar">
          <button
            class="array-toggle"
            type="button"
            aria-expanded={String(this.expanded)}
            aria-label={this.expanded ? '收起数组内容' : '展开数组内容'}
            title={this.expanded ? '收起数组内容' : '展开数组内容'}
            onClick={this.toggleExpanded}
          >
            <svg
              class={{ 'array-toggle-icon': true, 'is-expanded': this.expanded }}
              aria-hidden="true"
              viewBox="0 0 20 20"
            >
              <path d="m7 5 5 5-5 5" />
            </svg>
            <span class="array-count">共 {this.items.length} 项</span>
          </button>
          <div class="array-toolbar-actions">
            <button
              class="array-action array-action--items-toggle"
              type="button"
              disabled={this.items.length === 0}
              aria-label={allItemsExpanded ? '收起全部数组项' : '展开全部数组项'}
              title={allItemsExpanded ? '收起全部数组项' : '展开全部数组项'}
              onClick={this.toggleAllItemsExpanded}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20">
                {allItemsExpanded
                  ? <path d="m6 8 4-4 4 4M6 12l4 4 4-4" />
                  : <path d="m6 5 4 4 4-4M6 15l4-4 4 4" />}
              </svg>
              {allItemsExpanded ? '收起各项' : '展开各项'}
            </button>
            <button
              class="array-action array-action--add"
              type="button"
              disabled={this.disabled}
              onClick={this.addItem}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20">
                <path d="M10 4v12M4 10h12" />
              </svg>
              添加一项
            </button>
          </div>
        </div>

        <div class="array-content" hidden={!this.expanded}>
          {this.items.length === 0 && (
            // 整个空状态区域就是添加按钮，点击任意位置添加第一项。
            <button
              class="array-empty"
              type="button"
              disabled={this.disabled}
              aria-label="添加第一项"
              onClick={this.addItem}
            >
              暂无内容，点击添加第一项
            </button>
          )}

          <div class="array-items">
            {this.items.map((item, index) => {
              const itemExpanded = this.isItemExpanded(index);
              const contentId = `${this.fieldId}-array-item-${index}-content`;
              return (
                <section
                  class={{ 'array-item': true, 'is-collapsed': !itemExpanded }}
                  key={`${this.fieldId}[${index}]`}
                >
                  <header class="array-item-header">
                    <button
                      class="array-item-toggle"
                      type="button"
                      aria-expanded={String(itemExpanded)}
                      aria-controls={contentId}
                      aria-label={`${itemExpanded ? '收起' : '展开'}第 ${index + 1} 项`}
                      onClick={() => this.toggleItemExpanded(index)}
                    >
                      <svg
                        class={{
                          'array-item-toggle-icon': true,
                          'is-expanded': itemExpanded
                        }}
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                      >
                        <path d="m7 5 5 5-5 5" />
                      </svg>
                      <span>第 {index + 1} 项</span>
                    </button>
                    <div class="array-item-actions">
                      <button
                        class="array-action array-action--move"
                        type="button"
                        disabled={this.disabled || index === 0}
                        aria-label={`上移第 ${index + 1} 项`}
                        title="上移"
                        onClick={() => this.moveItem(index, -1)}
                      >
                        <svg aria-hidden="true" viewBox="0 0 20 20">
                          <path d="M10 15V5m-4 4 4-4 4 4" />
                        </svg>
                      </button>
                      <button
                        class="array-action array-action--move"
                        type="button"
                        disabled={this.disabled || index === this.items.length - 1}
                        aria-label={`下移第 ${index + 1} 项`}
                        title="下移"
                        onClick={() => this.moveItem(index, 1)}
                      >
                        <svg aria-hidden="true" viewBox="0 0 20 20">
                          <path d="M10 5v10m-4-4 4 4 4-4" />
                        </svg>
                      </button>
                      <button
                        class="array-action array-action--remove"
                        type="button"
                        disabled={this.disabled}
                        aria-label={`删除第 ${index + 1} 项`}
                        title={`删除第 ${index + 1} 项`}
                        onClick={() => this.removeItem(index)}
                      >
                        <svg aria-hidden="true" viewBox="0 0 20 20">
                          <path d="M4 6h12M8 6V4h4v2m-6 0 1 10h6l1-10M8.5 9v4M11.5 9v4" />
                        </svg>
                        <span>删除</span>
                      </button>
                    </div>
                  </header>
                  <div
                    class="array-item-content"
                    id={contentId}
                    hidden={!itemExpanded}
                  >
                    <form-easy-field
                      field={element}
                      fieldId={`${this.fieldId}[${index}]`}
                      formKey={this.formKey}
                      formInstanceId={this.formInstanceId}
                      labelPosition={this.labelPosition}
                      basicFieldRenderer={this.basicFieldRenderer}
                      componentDataManager={this.componentDataManager}
                      endpointManager={this.endpointManager}
                      value={item}
                      eventCenter={this.eventCenter}
                      formValueStore={this.formValueStore}
                      fieldDefinitions={this.fieldDefinitions}
                      renderDepth={this.renderDepth + 1}
                      maxRenderDepth={this.maxRenderDepth}
                      parentDisabled={this.disabled}
                      onValueChange={(event: CustomEvent<unknown>) =>
                        this.changeItem(index, event)
                      }
                    />
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    );
  }
}
