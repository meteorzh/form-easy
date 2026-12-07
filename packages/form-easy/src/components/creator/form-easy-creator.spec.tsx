import { h } from '@stencil/core';
import { newSpecPage } from '@stencil/core/testing';
import type { FormChangeDetail, FormSchema } from '../../types';
import { validateFormSchema } from '../../validation/schema';
import creatorSchemaJson from './creator-schema.json';
import { FormEasyCreator } from './form-easy-creator';
import type { FormEasyCreatorChangeDetail } from './types';

describe('设计器直接维护 FormSchema', () => {
  it('设计器自身的动态表单 Schema 符合完整结构约束', () => {
    const validation = validateFormSchema(creatorSchemaJson);

    expect(validation.valid).toBe(true);
    expect(validation.issues).toEqual([]);
  });

  it.each([false, true])('按属性显示标题并固定标签位置（匿名模式 %s）', async anonymous => {
    const value: FormSchema = { key: 'custom', labelPosition: 'left', fields: [] };
    const page = await newSpecPage({
      components: [FormEasyCreator],
      template: () => <form-easy-creator value={value} anonymous={anonymous} />
    });
    const creator = page.root as HTMLFormEasyCreatorElement;
    const editorSchema = () => creator.querySelector('form-easy')!.schema;
    expect(creator.querySelector('h1')).toBeNull();
    expect(editorSchema().fields.some(field => field.key === 'labelPosition')).toBe(true);

    creator.designerTitle = '编辑表单';
    creator.labelPosition = 'right';
    await page.waitForChanges();

    expect(creator.querySelector('h1')?.textContent).toBe('编辑表单');
    expect(editorSchema().fields.some(field => field.key === 'labelPosition')).toBe(false);
    expect(await creator.getSchema()).toMatchObject({ key: 'custom', labelPosition: 'right' });

    creator.designerTitle = '';
    creator.labelPosition = undefined;
    await page.waitForChanges();

    expect(creator.querySelector('h1')).toBeNull();
    expect(editorSchema().fields.some(field => field.key === 'labelPosition')).toBe(true);
  });

  it('通过方法暴露驱动设计器的内置 Schema 作为示例数据', async () => {
    const page = await newSpecPage({
      components: [FormEasyCreator],
      template: () => <form-easy-creator />
    });
    const creator = page.root as HTMLElement & {
      getDesignerSchema(): Promise<FormSchema>;
    };
    const schema = await creator.getDesignerSchema();

    expect(schema.key).toBe('formEasyCreator');
    expect(validateFormSchema(schema).valid).toBe(true);
  });

  it('直接载入外部 Schema，不再创建中间草稿对象', async () => {
    const schema: FormSchema = {
      key: 'directCreatorValue',
      name: '直接编辑 Schema',
      definitions: {
        text: {
          category: 'basic',
          dataType: 'string'
        }
      },
      fields: [
        {
          $ref: 'text',
          key: 'title',
          name: '标题',
          defaultValue: null
        }
      ]
    };
    const page = await newSpecPage({
      components: [FormEasyCreator],
      template: () => <form-easy-creator value={schema} />
    });
    const creator = page.root as HTMLElement & {
      /** 获取设计器当前直接维护的 Schema。 */
      getSchema(): Promise<FormSchema>;
    };

    expect(await creator.getSchema()).toBe(schema);
  });

  it('将内部动态表单输出直接作为 Schema 和变更事件数据', async () => {
    const initialSchema: FormSchema = {
      key: 'initialForm',
      name: '初始表单',
      fields: []
    };
    const changedSchema: FormSchema = {
      key: 'changedForm',
      name: '修改后的表单',
      fields: [
        {
          key: 'enabled',
          name: '启用状态',
          category: 'basic',
          dataType: 'boolean',
          defaultValue: false
        }
      ]
    };
    const page = await newSpecPage({
      components: [FormEasyCreator],
      template: () => <form-easy-creator value={initialSchema} />
    });
    const creator = page.root as HTMLElement & {
      /** 获取设计器当前直接维护的 Schema。 */
      getSchema(): Promise<FormSchema>;
    };
    let changeDetail: FormEasyCreatorChangeDetail | undefined;
    creator.addEventListener('schemaChange', event => {
      changeDetail = (
        event as CustomEvent<FormEasyCreatorChangeDetail>
      ).detail;
    });
    const formChangeDetail: FormChangeDetail = {
      fieldId: 'formEasyCreator.name',
      value: changedSchema.name,
      formData: changedSchema as unknown as Record<string, unknown>
    };

    creator.querySelector('form-easy')!.dispatchEvent(new CustomEvent(
      'formChange',
      {
        detail: formChangeDetail,
        bubbles: true,
        composed: true
      }
    ));
    await page.waitForChanges();

    expect(await creator.getSchema()).toBe(changedSchema);
    expect(changeDetail?.schema).toBe(changedSchema);
    expect(changeDetail?.validation.valid).toBe(true);
  });
});
