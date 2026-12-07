<script setup lang="ts">
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue';
import type { FormSchema, LabelPosition, UserEvent } from '@wenzhencn/form-easy';
import { FormEasy, FormEasyCreator } from '@wenzhencn/form-easy-vue';
import { elementPlusRenderer } from './element-plus-renderer';
import { playgroundVueRenderer } from './playground-vue-renderer';

/** 按需加载 README 阅读器，避免 Markdown 解析器增加示例首屏体积。 */
const ReadmeDocument = defineAsyncComponent(() => import('./components/ReadmeDocument.vue'));

/** 当前展示示例工作台、表单设计器还是 README 文档。 */
const activeView = ref<'examples' | 'creator' | 'documentation'>('examples');

/** 设计器表单预览当前使用的渲染器类型。 */
const activeCreatorRenderer = ref<'h5' | 'elementPlus'>('h5');

/** 设计器当前是否使用匿名模式：不显示表单 key 和表单名的输入。 */
const creatorAnonymous = ref(false);
const creatorDesignerTitle = shallowRef('');
const creatorLabelPosition = shallowRef<LabelPosition | undefined>(undefined);

/** 设计器是否正在载入表单配置；载入期间不能切换模式。 */
const creatorLoading = ref(false);

/** 将设计器渲染器选择转换为可传入组件的渲染器实例。 */
const creatorRenderer = computed(() =>
  activeCreatorRenderer.value === 'elementPlus' ? elementPlusRenderer : null
);

/** 设计器示例默认加载的不含字段的空白 schema。 */
const blankCreatorSchema: FormSchema = {
  key: 'newForm',
  name: '',
  labelPosition: 'left',
  fields: []
};

/** 设计器初始化时载入的全类型、嵌套结构与递归引用综合示例。 */
const comprehensiveCreatorSchema: FormSchema = {
  key: 'comprehensiveCreatorForm',
  name: '综合业务表单设计示例',
  labelPosition: 'top',
  definitions: {
    address: {
      category: 'object',
      fields: [
        {
          key: 'province',
          name: '省份',
          category: 'basic',
          dataType: 'string',
          required: true
        },
        {
          key: 'city',
          name: '城市',
          category: 'basic',
          dataType: 'string',
          required: true
        },
        {
          key: 'detail',
          name: '详细地址',
          category: 'basic',
          dataType: 'string'
        }
      ]
    },
    contact: {
      category: 'object',
      fields: [
        {
          key: 'type',
          name: '联系方式类型',
          category: 'basic',
          dataType: 'string',
          component: 'select',
          componentData: [
            { label: '手机', value: 'mobile' },
            { label: '邮箱', value: 'email' }
          ],
          required: true
        },
        {
          key: 'value',
          name: '联系方式',
          category: 'basic',
          dataType: 'string',
          required: true
        }
      ]
    },
    categoryNode: {
      category: 'object',
      fields: [
        {
          key: 'name',
          name: '分类名称',
          category: 'basic',
          dataType: 'string',
          required: true
        },
        {
          key: 'children',
          name: '子分类',
          category: 'array',
          element: { $ref: 'categoryNode' }
        }
      ]
    }
  },
  fields: [
    {
      key: 'title',
      name: '字符串：表单标题',
      category: 'basic',
      dataType: 'string',
      required: true,
      defaultValue: '综合动态表单',
      hint: '覆盖 required、defaultValue、hint、rules 和组件属性。',
      affixes: {
        labelAfter: [
          {
            type: 'link',
            text: '文档',
            href: 'https://github.com/meteorzh/form-easy#readme',
            target: '_blank'
          }
        ]
      },
      rules: [
        { type: 'minLength', value: 2 },
        { type: 'maxLength', value: 30 }
      ],
      componentProperties: {
        placeholder: '请输入表单标题'
      }
    },
    {
      key: 'quantity',
      name: '数字：申请数量',
      category: 'basic',
      dataType: 'number',
      defaultValue: 10,
      rules: [
        { type: 'min', value: 1 },
        { type: 'max', value: 100 }
      ],
      componentProperties: {
        min: 1,
        max: 100
      },
      affixes: {
        controlAfter: [{ type: 'text', text: '件' }]
      }
    },
    {
      key: 'enabled',
      name: '布尔：是否启用',
      category: 'basic',
      dataType: 'boolean',
      defaultValue: true
    },
    {
      key: 'effectiveDate',
      name: '日期：生效日期',
      category: 'basic',
      dataType: 'date',
      defaultValue: '2026-09-11'
    },
    {
      key: 'updatedAt',
      name: '日期时间：更新时间',
      category: 'basic',
      dataType: 'datetime',
      defaultValue: '2026-09-11T09:30'
    },
    {
      key: 'reminderTime',
      name: '时间：提醒时间',
      category: 'basic',
      dataType: 'time',
      defaultValue: '09:30'
    },
    {
      key: 'status',
      name: 'Select：业务状态',
      category: 'basic',
      dataType: 'string',
      component: 'select',
      componentData: [
        { label: '草稿', value: 'draft' },
        { label: '已启用', value: 'enabled' },
        { label: '已停用', value: 'disabled' }
      ],
      defaultValue: 'draft',
      rules: [
        { type: 'enum', value: ['draft', 'enabled', 'disabled'] }
      ]
    },
    {
      key: 'attachment',
      name: 'Upload：附件地址',
      category: 'basic',
      dataType: 'string',
      component: 'upload',
      omitNull: true,
      componentProperties: {
        accept: 'image/*,.pdf'
      }
    },
    {
      key: 'showAdvanced',
      name: '绑定源：显示高级配置',
      category: 'basic',
      dataType: 'boolean',
      defaultValue: false
    },
    {
      key: 'advancedNotes',
      name: 'Visible 绑定：高级说明',
      category: 'basic',
      dataType: 'string',
      omitWhenHidden: true,
      binds: [
        {
          target: 'visible',
          params: {
            sourceFieldValue: 'comprehensiveCreatorForm.showAdvanced'
          }
        }
      ]
    },
    {
      key: 'profile',
      name: '对象：申请人资料',
      category: 'object',
      required: true,
      defaultValue: {
        email: 'demo@example.com',
        address: {
          province: '四川省',
          city: '成都市',
          detail: '天府大道 1 号'
        }
      },
      fields: [
        {
          key: 'email',
          name: '对象子字段：邮箱',
          category: 'basic',
          dataType: 'string',
          required: true,
          rules: [
            {
              type: 'pattern',
              value: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
              message: '请输入有效的邮箱地址。'
            }
          ]
        },
        {
          $ref: 'address',
          key: 'address',
          name: 'Definitions：复用地址对象'
        }
      ]
    },
    {
      key: 'tags',
      name: '数组：字符串标签',
      category: 'array',
      defaultValue: ['动态表单', '递归'],
      rules: [
        { type: 'minLength', value: 1 }
      ],
      element: {
        category: 'basic',
        dataType: 'string',
        hint: '匿名基础数组元素'
      }
    },
    {
      key: 'contacts',
      name: '数组：Definitions 对象元素',
      category: 'array',
      defaultValue: [
        { type: 'mobile', value: '13800000000' },
        { type: 'email', value: 'contact@example.com' }
      ],
      element: { $ref: 'contact' }
    },
    {
      key: 'metadata',
      name: 'Record：动态扩展属性',
      category: 'record',
      defaultValue: {
        environment: 'production',
        owner: 'form-easy'
      },
      rules: [
        { type: 'minLength', value: 1 },
        { type: 'maxLength', value: 6 }
      ],
      kvDef: {
        key: {
          name: '键',
          hints: [
            {
              position: 'aboveLabel',
              trigger: 'hover',
              content: '键不能为空、不能重复，并且必须以字母开头。'
            }
          ],
          rules: [
            {
              type: 'pattern',
              value: '^[A-Za-z][A-Za-z0-9_-]*$',
              message: '属性名需以字母开头，且只能包含字母、数字、下划线和连字符。'
            }
          ],
          componentProperties: {
            placeholder: '例如 environment'
          }
        },
        value: {
          category: 'basic',
          dataType: 'string',
          componentProperties: {
            placeholder: '请输入属性值'
          }
        }
      }
    },
    {
      key: 'emptyObject',
      name: '对象：Null 延迟创建',
      category: 'object',
      fields: [
        {
          key: 'description',
          name: '延迟创建后的说明',
          category: 'basic',
          dataType: 'string'
        }
      ]
    },
    {
      $ref: 'categoryNode',
      key: 'categoryTree',
      name: '递归：分类树',
      defaultValue: {
        name: '根分类',
        children: [
          {
            name: '默认子分类',
            children: []
          }
        ]
      }
    }
  ]
};

/** 设计器当前正在编辑的 schema；默认保持空白。 */
const creatorSchemaValue = ref<FormSchema>(blankCreatorSchema);

/** 设计器组件实例，用于读取设计器自身使用的 schema。 */
const creatorElement = ref<{
  getDesignerSchema?: () => Promise<FormSchema>;
} | null>(null);

/** 使用独立副本将覆盖全面的示例 schema 填入设计器。 */
function fillComprehensiveCreatorSchema(): void {
  creatorSchemaValue.value = JSON.parse(
    JSON.stringify(comprehensiveCreatorSchema)
  ) as FormSchema;
}

/** 使用独立副本将设计器自身的 schema 填入设计器。 */
async function fillDesignerOwnSchema(): Promise<void> {
  const source = await creatorElement.value?.getDesignerSchema?.();
  if (!source) return;
  creatorSchemaValue.value = JSON.parse(
    JSON.stringify(source)
  ) as FormSchema;
}

/** 演示基础、对象、数组和事件驱动字段。 */
const schema: FormSchema = {
  key: 'form1',
  name: 'form-easy 全功能示例表单',
  definitions: {
    recursiveTreeNode: {
      category: 'object',
      fields: [
        {
          key: 'nodeName',
          name: '递归节点：名称',
          category: 'basic',
          dataType: 'string',
          required: true
        },
        {
          key: 'children',
          name: '递归节点：子节点列表',
          category: 'array',
          element: { $ref: 'recursiveTreeNode' }
        }
      ]
    }
  },
  fields: [
    {
      key: 'stringDefault',
      name: '基础字段：字符串默认值示例',
      category: 'basic',
      dataType: 'string',
      componentProperties: {
        placeholder: 'Element Plus 输入框'
      },
      required: true,
      hint: '展示 string、required、hint 和 defaultValue 配置。标签后的链接会派发用户事件。',
      defaultValue: '默认字符串',
      affixes: {
        labelBefore: [
          { type: 'icon', src: '/favicon.svg', alt: '示例' }
        ],
        labelAfter: [
          {
            type: 'link',
            text: '填写说明',
            events: [
              {
                event: 'click',
                name: 'openFieldHelp',
                payload: { field: 'stringDefault' }
              }
            ]
          }
        ]
      }
    },
    {
      key: 'numberField',
      name: '基础字段：数字类型示例',
      category: 'basic',
      dataType: 'number',
      componentProperties: {
        min: 0,
        max: 9999
      },
      defaultValue: 100,
      affixes: {
        controlBefore: [{ type: 'text', text: '¥' }],
        controlAfter: [
          { type: 'text', text: '元' },
          { type: 'image', src: '/favicon.svg', alt: '金额示意' }
        ]
      }
    },
    {
      key: 'rulesTextField',
      name: 'Rules 校验：必填、长度与正则示例',
      category: 'basic',
      dataType: 'string',
      required: true,
      defaultValue: 'ab',
      rules: [
        { type: 'minLength', value: 3, message: '用户名至少需要 3 个字符。' },
        { type: 'maxLength', value: 12 },
        { type: 'pattern', value: '^[a-zA-Z0-9]+$', message: '用户名只能包含字母和数字。' }
      ],
      hint: '初始值长度不足会显示错误；输入 3～12 位字母或数字后通过校验。'
    },
    {
      key: 'rulesNumberField',
      name: 'Rules 校验：数字范围示例',
      category: 'basic',
      dataType: 'number',
      defaultValue: 120,
      rules: [
        { type: 'min', value: 1 },
        { type: 'max', value: 100, message: '数量不能超过 100。' }
      ],
      hint: '输入值必须处于 1～100。'
    },
    {
      key: 'invalidRuleConfigurationField',
      name: 'Rules 校验：不兼容规则配置错误示例',
      category: 'basic',
      dataType: 'number',
      defaultValue: 18,
      rules: [
        { type: 'pattern', value: '^\\d+$' }
      ],
      hint: 'number 字段不支持 pattern，框架会显示 schema 配置错误并输出控制台错误。'
    },
    {
      key: 'booleanField',
      name: '基础字段：布尔类型示例',
      category: 'basic',
      dataType: 'boolean',
      defaultValue: true
    },
    {
      key: 'selectField',
      name: '默认组件：select 与 componentDataKey 选项加载示例',
      category: 'basic',
      dataType: 'string',
      component: 'select',
      componentDataKey: 'playground-status-options',
      componentProperties: {
        placeholder: '请选择状态'
      },
      hint: '核心包会预注册 select；该示例通过全局解析器异步加载选项。',
      defaultValue: 'draft'
    },
    {
      key: 'selectDataFailureField',
      name: '组件数据：select 选项加载失败示例',
      category: 'basic',
      dataType: 'string',
      component: 'select',
      componentDataKey: 'playground-missing-options',
      hint: '数据键不存在时会显示字段级错误，且不会挂载实际 select 组件。'
    },
    {
      key: 'uploadField',
      name: '异步端点：单文件上传组件示例',
      category: 'basic',
      dataType: 'string',
      component: 'upload',
      componentProperties: {
        accept: 'image/*'
      },
      hint: '选择文件后通过 EndpointManager 调用 upload 端点，字段值保存返回的 URL 字符串。'
    },
    {
      key: 'multipleUploadField',
      name: '异步端点：多文件上传组件示例',
      category: 'basic',
      dataType: 'string',
      component: 'upload',
      componentProperties: {
        accept: 'image/*',
        multiple: true
      },
      hint: '多文件模式下，字段值保存为上传 URL 数组的 JSON 字符串。'
    },
    {
      key: 'dateField',
      name: '基础字段：日期类型示例',
      category: 'basic',
      dataType: 'date',
      componentProperties: {
        type: 'date'
      },
      defaultValue: '2026-08-30'
    },
    {
      key: 'dateTimeField',
      name: '基础字段：日期时间类型示例',
      category: 'basic',
      dataType: 'datetime',
      componentProperties: {
        type: 'datetime'
      },
      defaultValue: '2026-08-30T09:30'
    },
    {
      key: 'timeField',
      name: '基础字段：时间类型示例',
      category: 'basic',
      dataType: 'time',
      defaultValue: '09:30'
    },
    {
      key: 'vueComponent',
      name: '渲染器差异：Vue 自定义组件与属性透传示例',
      category: 'basic',
      dataType: 'string',
      component: 'playgroundVueInput',
      componentProperties: {
        placeholder: '此属性仅由 Vue 自定义组件以醒目的样式呈现。'
      },
      hint: 'H5 与 Element Plus 渲染器未注册该显式自定义组件时会显示缺失组件错误；Vue 渲染器会使用已注册的 Vue 组件。'
    },
    {
      key: 'objectField',
      name: '对象字段：无独立表单键的子表单示例',
      category: 'object',
      defaultValue: {
        nickname: '默认昵称',
        address: { city: '成都' }
      },
      fields: [
        {
          key: 'nickname',
          name: '对象子字段：字符串默认值示例',
          category: 'basic',
          dataType: 'string',
          required: true,
          defaultValue: 'form-easy'
        },
        {
          key: 'address',
          name: '对象子字段：嵌套对象字段示例',
          category: 'object',
          fields: [
            {
              key: 'city',
              name: '嵌套对象子字段：城市',
              category: 'basic',
              dataType: 'string',
              defaultValue: '成都'
            }
          ]
        }
      ]
    },
    {
      key: 'emptyObjectField',
      name: '对象字段：空值延迟初始化示例',
      category: 'object',
      hint: '初始值为 null，仅显示编辑按钮；点击后才创建对象并渲染子表单。',
      fields: [
        {
          key: 'title',
          name: '延迟初始化对象子字段：标题默认值示例',
          category: 'basic',
          dataType: 'string',
          defaultValue: '新建对象'
        },
        {
          key: 'description',
          name: '延迟初始化对象子字段：空值示例',
          category: 'basic',
          dataType: 'string',
          hint: '对象创建时未配置默认值的子字段初始化为 null。'
        }
      ]
    },
    {
      key: 'recordField',
      name: 'Record 字段：动态键值示例',
      category: 'record',
      hint: '键由用户输入，值使用统一的基础字段。这个字段只能在标签两侧放展示内容。',
      defaultValue: {
        environment: 'production',
        owner: 'form-easy'
      },
      affixes: {
        labelAfter: [{ type: 'text', text: '动态' }]
      },
      kvDef: {
        key: {
          name: '键',
          hints: [
            {
              position: 'aboveLabel',
              trigger: 'hover',
              content: '键不能为空、不能重复，并且必须以字母开头。'
            }
          ],
          rules: [
            {
              type: 'pattern',
              value: '^[A-Za-z][A-Za-z0-9_-]*$',
              message: '属性名需以字母开头，且只能包含字母、数字、下划线和连字符。'
            }
          ],
          componentProperties: {
            placeholder: '例如 environment'
          }
        },
        value: {
          category: 'basic',
          dataType: 'string',
          componentProperties: {
            placeholder: '请输入属性值'
          }
        }
      }
    },
    {
      key: 'stringArray',
      name: '数组字段：基础字符串元素的增删示例',
      category: 'array',
      element: {
        category: 'basic',
        dataType: 'string',
        hint: '数组元素定义没有 key 和 name。'
      },
      defaultValue: ['默认标签一', '默认标签二']
    },
    {
      key: 'objectArray',
      name: '数组字段：对象元素的递归渲染示例',
      category: 'array',
      element: {
        category: 'object',
        fields: [
          {
            key: 'itemName',
            name: '数组对象元素：名称',
            category: 'basic',
            dataType: 'string',
            affixes: {
              controlAfter: [{ type: 'text', text: '项' }]
            }
          },
          {
            key: 'itemEnabled',
            name: '数组对象元素：布尔值',
            category: 'basic',
            dataType: 'boolean'
          }
        ]
      },
      defaultValue: [{ itemName: '默认对象元素', itemEnabled: true }]
    },
    {
      $ref: 'recursiveTreeNode',
      key: 'recursiveTree',
      name: 'Definitions：$ref 递归树形字段示例',
      hint: '子节点数组继续引用 recursiveTreeNode，可按实际数据深度逐层渲染。',
      defaultValue: {
        nodeName: '根节点',
        children: [
          {
            nodeName: '默认子节点',
            children: []
          }
        ]
      }
    },
    {
      key: 'eventSource',
      name: '事件订阅：onChange 事件源示例',
      category: 'basic',
      dataType: 'string',
      hint: '修改此值会通过 eventSubscriptions 隐藏下一字段。'
    },
    {
      key: 'eventSubscriptionTarget',
      name: '事件订阅：hide handle 目标示例',
      category: 'basic',
      dataType: 'string',
      eventSubscriptions: [
        {
          sourceFormKey: 'form1',
          sourceFieldKey: 'form1.eventSource',
          eventName: 'onChange',
          handle: 'hide'
        }
      ]
    },
    {
      key: 'visibleBindingSource',
      name: 'visible 绑定：onChange 布尔值绑定源示例',
      category: 'basic',
      dataType: 'string',
      hint: '空字符串会隐藏下一字段，非空字符串会显示下一字段。'
    },
    {
      key: 'visibleBindingTarget',
      name: 'visible 绑定：目标字段示例',
      category: 'basic',
      dataType: 'string',
      binds: [
        {
          target: 'visible',
          params: {
            sourceFieldValue: 'form1.visibleBindingSource'
          },
          resolver: 'return sourceFieldValue === "1";'
        }
      ]
    },
    {
      key: 'enableBindingSource',
      name: 'enable 绑定：onChange 布尔值绑定源示例',
      category: 'basic',
      dataType: 'string',
      hint: '空字符串会禁用下一字段，非空字符串会启用下一字段。'
    },
    {
      key: 'enableBindingTarget',
      name: 'enable 绑定：目标字段示例',
      category: 'basic',
      dataType: 'string',
      binds: [
        {
          target: 'enable',
          params: {
            sourceFieldValue: 'form1.enableBindingSource'
          }
        }
      ]
    },
    {
      key: 'valueBindingSource',
      name: 'value 绑定：onChange 绑定源示例',
      category: 'basic',
      dataType: 'string',
      hint: '修改此值会同步到下一字段。'
    },
    {
      key: 'valueBindingTarget',
      name: 'value 绑定：目标字段示例',
      category: 'basic',
      dataType: 'string',
      binds: [
        {
          target: 'value',
          params: {
            sourceFieldValue: 'form1.valueBindingSource'
          }
        }
      ]
    }
  ]
};

/** 当前选中的一级渲染器。 */
const activeRenderer = ref<'h5' | 'vue' | 'elementPlus'>('h5');

/** 当前选中的二级初始化场景。 */
const activeScenario = ref<'default' | 'preset'>('default');

/** 交互示例中最近一次展示位用户事件的说明。 */
const affixEventNotice = ref('');

/** 响应示例链接派发的用户事件。展示位不写字段值，只把动作交给使用方。 */
function handleUserEvent(event: UserEvent): void {
  if (event.name !== 'openFieldHelp') return;
  const payload = event.payload;
  const field = payload && typeof payload === 'object' && 'field' in payload
    ? String(payload.field)
    : event.name;
  affixEventNotice.value = `已收到展示位用户事件 openFieldHelp，字段：${field}`;
}

/** 当前示例表单的字段标签位置。 */
const labelPosition = ref<'left' | 'top' | 'right'>('left');

/** 标签位置切换器提供的可选项。 */
const labelPositions = ['left', 'top', 'right'] as const;

/** 按一级选择返回表单级渲染器；null 强制使用核心默认 H5 渲染。 */
const selectedRenderer = computed(() =>
  activeRenderer.value === 'vue'
    ? playgroundVueRenderer
    : activeRenderer.value === 'elementPlus'
      ? elementPlusRenderer
      : null
);

/** 将当前标签位置合并到传递给表单组件的 schema。 */
const activeSchema = computed(() => ({
  ...schema,
  labelPosition: labelPosition.value
}));

/** 用于演示预设值覆盖与缺失字段回退 null 的数据。 */
const presetValue = {
  stringDefault: '预设值覆盖字符串默认值',
  numberField: 2026,
  booleanField: false,
  selectField: 'enabled',
  objectField: {
    nickname: '预设昵称'
  },
  recordField: {
    environment: 'preset',
    owner: 'playground'
  },
  stringArray: ['预设标签 A', '预设标签 B'],
  valueBindingSource: '预设同步值'
};

/** 当前工作台对应的说明标题。 */
const rendererTitle = computed(() =>
  activeRenderer.value === 'h5'
    ? '默认 H5 渲染器'
    : activeRenderer.value === 'vue'
      ? 'Vue 渲染器'
      : 'Vue + Element UI 渲染器'
);
</script>

<template>
  <main class="playground">
    <header class="masthead">
      <div class="brand">
        <span class="brand-mark">fe</span>
        <span>form-easy</span>
      </div>
      <nav class="view-nav" aria-label="页面内容">
        <button
          type="button"
          :class="{ active: activeView === 'examples' }"
          :aria-pressed="activeView === 'examples'"
          @click="activeView = 'examples'"
        >
          交互示例
        </button>
        <button
          type="button"
          :class="{ active: activeView === 'creator' }"
          :aria-pressed="activeView === 'creator'"
          @click="activeView = 'creator'"
        >
          表单设计器
        </button>
        <button
          type="button"
          :class="{ active: activeView === 'documentation' }"
          :aria-pressed="activeView === 'documentation'"
          @click="activeView = 'documentation'"
        >
          README 文档
        </button>
      </nav>
      <p>动态表单组件工作台</p>
    </header>

    <section v-if="activeView === 'examples'" class="workspace" aria-labelledby="page-title">
      <div class="workspace-heading">
        <div>
          <p class="eyebrow">PLAYGROUND / VUE</p>
          <h1 id="page-title">动态表单示例</h1>
          <p class="description">在同一份 schema 下，检查不同渲染器与初始化策略的表现。</p>
        </div>
        <div class="workspace-actions">
          <div class="label-position-control" role="group" aria-label="字段标签位置">
            <span>标签位置</span>
            <button
              v-for="position in labelPositions"
              :key="position"
              type="button"
              :class="{ active: labelPosition === position }"
              :aria-pressed="labelPosition === position"
              @click="labelPosition = position"
            >
              {{ position }}
            </button>
          </div>
          <span class="status"><i></i>组件已加载</span>
        </div>
      </div>

      <div class="renderer-workbench">
        <nav class="renderer-rail" aria-label="渲染器选择">
          <p>RENDERER</p>
          <button :class="{ active: activeRenderer === 'h5' }" :aria-current="activeRenderer === 'h5' ? 'page' : undefined" type="button" @click="activeRenderer = 'h5'">
            <strong>H5</strong><span>默认控件</span>
          </button>
          <button :class="{ active: activeRenderer === 'vue' }" :aria-current="activeRenderer === 'vue' ? 'page' : undefined" type="button" @click="activeRenderer = 'vue'">
            <strong>Vue</strong><span>适配器渲染</span>
          </button>
          <button :class="{ active: activeRenderer === 'elementPlus' }" :aria-current="activeRenderer === 'elementPlus' ? 'page' : undefined" type="button" @click="activeRenderer = 'elementPlus'">
            <strong>Element UI</strong><span>Element Plus 组件</span>
          </button>
        </nav>

        <div class="workbench-main">
          <nav class="scenario-nav" aria-label="初始化场景">
            <button :class="{ active: activeScenario === 'default' }" :aria-pressed="activeScenario === 'default'" type="button" @click="activeScenario = 'default'">默认值加载</button>
            <button :class="{ active: activeScenario === 'preset' }" :aria-pressed="activeScenario === 'preset'" type="button" @click="activeScenario = 'preset'">预设值加载</button>
          </nav>

          <div class="content-grid">
            <section class="form-surface" aria-live="polite">
              <div class="tab-panel">
                <div class="panel-heading">
                  <span>{{ activeRenderer === 'h5' ? '01 / H5 DEFAULT' : activeRenderer === 'vue' ? '02 / VUE ADAPTER' : '03 / ELEMENT PLUS' }}</span>
                  <p>{{ activeScenario === 'default' ? '未传入预设值，字段按 schema 的默认值或 null 初始化。' : '传入预设值后，未出现在预设中的字段统一初始化为 null。' }}</p>
                </div>
                <FormEasy
                  :key="`${activeRenderer}-${activeScenario}-${labelPosition}`"
                  :schema="activeSchema"
                  :value="activeScenario === 'preset' ? presetValue : undefined"
                  :basic-field-renderer="selectedRenderer"
                  @user-event="handleUserEvent"
                />
              </div>
            </section>

            <aside class="inspector" aria-label="示例说明">
          <p class="eyebrow">{{ activeRenderer === 'h5' ? 'CORE RENDERER' : activeRenderer === 'vue' ? 'VUE ADAPTER' : 'ELEMENT PLUS' }}</p>
          <h2>{{ rendererTitle }}</h2>
          <p class="renderer-description">{{ activeRenderer === 'h5' ? '表单级传入 null，强制走 form-easy 内置 H5 控件与核心组件注册中心。' : activeRenderer === 'vue' ? '表单级传入 Vue renderer，组件名会从 Playground 的 Vue 专用注册中心解析。' : '表单级传入独立的 Element Plus renderer，会按数据类型自动解析 input、input-number、bool、date、datetime、time 等组件。' }}</p>
          <p class="current-position">当前标签位置：<strong>{{ labelPosition }}</strong></p>
          <p v-if="affixEventNotice" class="affix-event-notice">{{ affixEventNotice }}</p>
          <ol v-if="activeScenario === 'default'">
            <li>挂载表单控件并注册字段订阅。</li>
            <li>读取每个字段的 defaultValue。</li>
            <li>缺失默认值时写入 null 并触发 onChange。</li>
          </ol>
          <ol v-else>
            <li>挂载表单控件并注册字段订阅。</li>
            <li>仅按预设对象写入字段值。</li>
            <li>缺失字段写入 null 并触发 onChange。</li>
          </ol>
          <div v-if="activeScenario === 'preset'" class="preset-preview">
            <p>当前传入预设</p>
            <pre>{{ JSON.stringify(presetValue, null, 2) }}</pre>
          </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
    <section v-else-if="activeView === 'creator'" class="creator-page">
      <div class="creator-example-toolbar">
        <div>
          <p>CREATOR OPTIONS</p>
          <span>编辑模式切换左侧配置区是否显示表单 key 和表单名；预览渲染器只影响右侧“表单预览”，左侧配置区固定使用内置 H5 控件。</span>
        </div>
        <div class="creator-toolbar-actions">
          <div class="creator-toolbar-group">
            <button
              class="creator-schema-fill"
              type="button"
              @click="fillDesignerOwnSchema"
            >
              填入设计器自身 Schema
            </button>
            <button
              class="creator-schema-fill"
              type="button"
              @click="fillComprehensiveCreatorSchema"
            >
              填入完整 Schema 示例
            </button>
          </div>
          <div class="creator-toolbar-group creator-toolbar-properties">
            <label class="creator-toolbar-setting">
              <span>设计器标题</span>
              <input v-model="creatorDesignerTitle" type="text" placeholder="留空隐藏标题" />
            </label>
            <label class="creator-toolbar-setting">
              <span>字段标签位置</span>
              <select v-model="creatorLabelPosition">
                <option :value="undefined">在设计器内编辑</option>
                <option value="left">固定为左侧</option>
                <option value="top">固定为顶部</option>
                <option value="right">固定为右侧</option>
              </select>
            </label>
          </div>
          <div class="creator-toolbar-group">
            <div class="creator-renderer-switch" role="group" aria-label="设计器编辑模式">
              <span class="creator-switch-label" aria-hidden="true">编辑模式</span>
              <button
                type="button"
                :class="{ active: !creatorAnonymous }"
                :aria-pressed="!creatorAnonymous"
                :disabled="creatorLoading"
                title="显示表单 key 和表单名的输入"
                @click="creatorAnonymous = false"
              >
                普通
              </button>
              <button
                type="button"
                :class="{ active: creatorAnonymous }"
                :aria-pressed="creatorAnonymous"
                :disabled="creatorLoading"
                title="不显示表单 key 和表单名的输入，缺少 key 时自动生成"
                @click="creatorAnonymous = true"
              >
                匿名
              </button>
            </div>
            <div class="creator-renderer-switch" role="group" aria-label="右侧表单预览使用的渲染器">
              <span class="creator-switch-label" aria-hidden="true">预览渲染器</span>
              <button
                type="button"
                :class="{ active: activeCreatorRenderer === 'h5' }"
                :aria-pressed="activeCreatorRenderer === 'h5'"
                @click="activeCreatorRenderer = 'h5'"
              >
                H5
              </button>
              <button
                type="button"
                :class="{ active: activeCreatorRenderer === 'elementPlus' }"
                :aria-pressed="activeCreatorRenderer === 'elementPlus'"
                @click="activeCreatorRenderer = 'elementPlus'"
              >
                Element Plus
              </button>
            </div>
          </div>
        </div>
      </div>
      <FormEasyCreator
        ref="creatorElement"
        :value="creatorSchemaValue"
        :anonymous="creatorAnonymous"
        :designer-title="creatorDesignerTitle"
        :label-position="creatorLabelPosition"
        :basic-field-renderer="creatorRenderer"
        @loading="creatorLoading = true"
        @ready="creatorLoading = false"
      />
    </section>
    <ReadmeDocument v-else />
  </main>
</template>

<style>
:root {
  color: #172033;
  background: #f7f8fb;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

* { box-sizing: border-box; }

body { margin: 0; }

.playground { min-height: 100vh; background: #f7f8fb; }

.masthead {
  height: 64px;
  padding: 0 max(24px, calc((100vw - 1200px) / 2));
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: #f9fafb;
  background: #101827;
}

.masthead p { margin: 0; color: #a7b1c3; font-size: 13px; }

.view-nav {
  display: flex;
  align-self: stretch;
  gap: 28px;
}

.view-nav button {
  position: relative;
  padding: 0;
  color: #8f9aaf;
  background: transparent;
  border: 0;
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  font-weight: 650;
  line-height: 1;
  transition: color .16s ease;
}

.view-nav button::after {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 2px;
  content: "";
  background: #b9ff66;
  transform: scaleX(0);
  transition: transform .2s ease;
}

.view-nav button:hover,
.view-nav button.active {
  color: #f9fafb;
}

.view-nav button:focus-visible {
  outline: 2px solid #b9ff66;
  outline-offset: 4px;
}

.view-nav button.active::after {
  transform: scaleX(1);
}

.brand { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 720; letter-spacing: -0.02em; }

.brand-mark {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  color: #101827;
  background: #b9ff66;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 800;
}

.workspace { width: min(1200px, calc(100% - 48px)); margin: 0 auto; padding: 72px 0; }

.creator-page { width: min(1440px, calc(100% - 48px)); margin: 0 auto; padding: 60px 0 80px; }

.creator-example-toolbar { display: grid; gap: 16px; margin-bottom: 32px; padding-bottom: 18px; border-bottom: 1px solid #d9deea; }
.creator-example-toolbar p { margin: 0 0 7px; color: #27354f; font: 750 10px/1 ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .12em; }
.creator-example-toolbar span { color: #748096; font-size: 12px; }
.creator-toolbar-actions { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 20px; }
.creator-toolbar-group { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; min-width: 0; }
.creator-toolbar-properties { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: min(100%, 340px); }
.creator-toolbar-setting { display: grid; gap: 6px; min-width: 0; }
.creator-toolbar-setting input,
.creator-toolbar-setting select { box-sizing: border-box; width: 100%; min-width: 0; height: 36px; padding: 6px 8px; border: 1px solid #d9deea; background: #fff; color: #26334a; font: inherit; font-size: 12px; }
.creator-schema-fill,
.creator-renderer-switch button { white-space: nowrap; }
.creator-schema-fill { min-height: 36px; padding: 8px 14px; border: 1px solid #8caf60; color: #172033; background: #b9ff66; cursor: pointer; font: 750 11px/1 ui-monospace, SFMono-Regular, Consolas, monospace; transition: border-color .15s ease, background .15s ease, transform .15s ease; }
.creator-schema-fill:hover { border-color: #6f9442; background: #adf255; }
.creator-schema-fill:active { transform: translateY(1px); }
.creator-schema-fill:focus-visible { outline: 2px solid #172033; outline-offset: 3px; }
.creator-renderer-switch { display: flex; box-sizing: border-box; min-height: 36px; gap: 3px; padding: 3px; border: 1px solid #d9deea; background: #fff; }
.creator-renderer-switch button { padding: 8px 11px; border: 0; color: #68758a; background: transparent; cursor: pointer; font: 700 11px/1 ui-monospace, SFMono-Regular, Consolas, monospace; transition: color .15s ease, background .15s ease; }
.creator-renderer-switch button:hover { color: #101827; background: #f1f3f7; }
.creator-renderer-switch button.active { color: #101827; background: #b9ff66; }
.creator-renderer-switch button:disabled { cursor: not-allowed; opacity: .5; }
.creator-renderer-switch .creator-switch-label { align-self: center; padding: 0 6px 0 5px; color: #9aa4b5; font: 700 10px/1 ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .04em; white-space: nowrap; }

.workspace-heading { display: flex; align-items: end; justify-content: space-between; gap: 24px; margin-bottom: 38px; }
.workspace-actions { display: flex; align-items: end; flex-direction: column; gap: 14px; }

.eyebrow { margin: 0 0 10px; color: #69748a; font-size: 11px; font-weight: 750; letter-spacing: .14em; }

h1, h2, p { margin-top: 0; }

h1 { margin-bottom: 12px; color: #101827; font-size: clamp(32px, 5vw, 52px); letter-spacing: -.055em; line-height: .98; }

.description { margin-bottom: 0; color: #667085; font-size: 15px; }

.status { display: inline-flex; align-items: center; gap: 8px; color: #526078; font-size: 13px; white-space: nowrap; }
.status i { width: 7px; height: 7px; border-radius: 50%; background: #65c466; box-shadow: 0 0 0 4px #e1f4e0; }

.label-position-control { display: flex; align-items: center; gap: 3px; padding: 3px; border: 1px solid #d9deea; background: #fff; }
.label-position-control > span { padding: 0 8px; color: #748096; font-size: 12px; white-space: nowrap; }
.label-position-control button { border: 0; padding: 6px 8px; color: #68758a; background: transparent; cursor: pointer; font: 700 11px/1 ui-monospace, SFMono-Regular, Consolas, monospace; transition: color .15s ease, background .15s ease; }
.label-position-control button:hover { color: #101827; background: #f1f3f7; }
.label-position-control button.active { color: #101827; background: #b9ff66; }

.renderer-workbench { display: grid; grid-template-columns: 170px minmax(0, 1fr); min-height: 620px; border-top: 1px solid #d9deea; border-bottom: 1px solid #d9deea; }
.renderer-rail { display: flex; flex-direction: column; gap: 6px; padding: 28px 18px; border-right: 1px solid #d9deea; background: #f1f3f7; }
.renderer-rail p { margin: 0 0 10px; color: #778298; font: 750 10px/1 ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .12em; }
.renderer-rail button { display: grid; gap: 4px; padding: 12px; border: 1px solid transparent; border-radius: 6px; color: #69758a; background: transparent; cursor: pointer; text-align: left; transition: background .15s ease, border-color .15s ease, color .15s ease; }
.renderer-rail button:hover { color: #172033; background: #fff; }
.renderer-rail button.active { border-color: #a7d76a; color: #172033; background: #fff; box-shadow: 0 2px 7px rgb(23 32 51 / 5%); }
.renderer-rail strong { font-size: 15px; letter-spacing: -.02em; }
.renderer-rail span { font-size: 11px; }

.workbench-main { min-width: 0; }
.scenario-nav { display: flex; gap: 22px; padding: 21px 34px 0; border-bottom: 1px solid #e1e5ee; }
.scenario-nav button { position: relative; padding: 0 0 14px; border: 0; color: #7a8598; background: transparent; cursor: pointer; font: inherit; font-size: 13px; }
.scenario-nav button::after { position: absolute; right: 0; bottom: -1px; left: 0; height: 2px; content: ""; background: #101827; transform: scaleX(0); transition: transform .2s ease; }
.scenario-nav button:hover { color: #101827; }
.scenario-nav button.active { color: #101827; font-weight: 700; }
.scenario-nav button.active::after { transform: scaleX(1); }

.content-grid { display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 42px; padding: 30px 34px 38px; }

.form-surface { min-width: 0; }
.tab-panel { animation: panel-in .25s ease-out both; }

.panel-heading { display: flex; justify-content: space-between; gap: 24px; padding-bottom: 20px; border-bottom: 1px solid #e1e5ee; }
.panel-heading span { color: #27354f; font-size: 12px; font-weight: 750; letter-spacing: .08em; }
.panel-heading p { max-width: 340px; margin-bottom: 0; color: #738096; font-size: 13px; line-height: 1.5; text-align: right; }

.inspector { align-self: start; padding: 3px 0 0 24px; border-left: 1px solid #d9deea; }
.inspector h2 { margin-bottom: 18px; color: #1f2a3d; font-size: 20px; letter-spacing: -.035em; }
.renderer-description { margin-bottom: 18px; color: #68758a; font-size: 13px; line-height: 1.55; }
.current-position { margin-bottom: 20px; color: #718096; font-size: 13px; }
.current-position strong { color: #27354f; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
.affix-event-notice { margin: -8px 0 20px; color: #27500a; font-size: 13px; }
.inspector ol { padding-left: 19px; margin: 0; color: #68758a; font-size: 13px; line-height: 1.7; }
.inspector li + li { margin-top: 8px; }

.preset-preview { margin-top: 28px; }
.preset-preview p { margin-bottom: 8px; color: #4f5d73; font-size: 12px; font-weight: 700; }
.preset-preview pre { max-height: 270px; margin: 0; overflow: auto; padding: 12px; color: #b9ff66; background: #101827; font: 11px/1.55 "SFMono-Regular", Consolas, monospace; }

@keyframes panel-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

@media (max-width: 820px) {
  .workspace { width: min(100% - 32px, 640px); padding: 42px 0; }
  .creator-page { width: min(100% - 32px, 760px); padding: 42px 0 60px; }
  .masthead { padding: 0 16px; }
  .masthead p { display: none; }
  .view-nav { gap: 18px; margin-left: auto; }
  .workspace-heading, .panel-heading { align-items: flex-start; flex-direction: column; }
  .workspace-actions { align-items: flex-start; }
  .panel-heading p { text-align: left; }
  .renderer-workbench { grid-template-columns: 1fr; border-top: 0; }
  .renderer-rail { display: grid; grid-template-columns: 1fr 1fr; padding: 18px 0; border-right: 0; border-bottom: 1px solid #d9deea; background: transparent; }
  .renderer-rail p { grid-column: 1 / -1; padding: 0 2px; }
  .scenario-nav { padding: 20px 0 0; }
  .content-grid { grid-template-columns: 1fr; gap: 34px; }
  .inspector { padding: 22px 0 0; border-top: 1px solid #d9deea; border-left: 0; }
}
</style>
