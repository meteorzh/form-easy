import { h } from '@stencil/core';
import { newSpecPage } from '@stencil/core/testing';
import type { BasicFieldRenderer } from '../../renderers/basic-field-renderer';
import { FormEasyField } from '../form-easy-field/form-easy-field';
import { FormEasy } from '../form-easy/form-easy';
import { FormEasyArray } from './form-easy-array';

/** 创建无需挂载实际输入控件的数组交互测试渲染器。 */
function createTestRenderer(): BasicFieldRenderer {
  return {
    /** 数组折叠测试无需渲染具体输入控件。 */
    render: () => undefined,
    /** 测试渲染器没有需要释放的框架实例。 */
    unmount: () => undefined
  };
}

describe('数组字段展开与收起', () => {
  it('支持独立收起数组项并通过顶层按钮统一展开和收起', async () => {
    const page = await newSpecPage({
      components: [FormEasyArray, FormEasyField],
      template: () => (
        <form-easy-array
          field={{
            key: 'items',
            name: '数组',
            category: 'array',
            element: {
              category: 'basic',
              dataType: 'string'
            }
          }}
          fieldId="arrayForm.items"
          formKey="arrayForm"
          value={['第一项', '第二项']}
          basicFieldRenderer={createTestRenderer()}
        />
      )
    });
    await page.waitForChanges();

    const getContents = (): HTMLElement[] => Array.from(
      page.root!.querySelectorAll('.array-item-content')
    );
    const getItemToggles = (): HTMLButtonElement[] => Array.from(
      page.root!.querySelectorAll('.array-item-toggle')
    );
    const getAllItemsToggle = (): HTMLButtonElement => page.root!.querySelector(
      '.array-action--items-toggle'
    )!;

    expect(getContents().every(content => !content.hidden)).toBe(true);

    getItemToggles()[0].click();
    await page.waitForChanges();
    expect(getContents()[0].hidden).toBe(true);
    expect(getContents()[1].hidden).toBe(false);
    expect(getAllItemsToggle().textContent).toContain('展开各项');

    getAllItemsToggle().click();
    await page.waitForChanges();
    expect(getContents().every(content => !content.hidden)).toBe(true);
    expect(getAllItemsToggle().textContent).toContain('收起各项');

    getAllItemsToggle().click();
    await page.waitForChanges();
    expect(getContents().every(content => content.hidden)).toBe(true);
  });
});

it('上下移动会更新表单值、保留数组项折叠状态并遵守禁用限制', async () => {
  const originalItems = ['甲', '乙', '丙'];
  const page = await newSpecPage({
    components: [FormEasy, FormEasyArray, FormEasyField],
    template: () => (
      <form-easy
        schema={{
          key: 'arrayForm',
          fields: [{
            key: 'items',
            name: '数组',
            category: 'array',
            element: { category: 'basic', dataType: 'string' }
          }]
        }}
        value={{ items: originalItems }}
        basicFieldRenderer={createTestRenderer()}
      />
    )
  });
  const root = page.root!;
  for (let frame = 0; frame < 40 && root.querySelector('.form-schema-loading'); frame++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    await page.waitForChanges();
  }
  expect(root.querySelector('.form-schema-loading')).toBeNull();
  const getButton = (label: string) => root.querySelector<HTMLButtonElement>(
    `.array-action--move[aria-label="${label}"]`
  )!;
  const getCollapsedItems = () => Array.from(
    root.querySelectorAll<HTMLElement>('.array-item-content'),
    content => content.hidden
  );
  const onFormChange = jest.fn();
  root.addEventListener('formChange', onFormChange);

  expect(getButton('上移第 1 项').hasAttribute('disabled')).toBe(true);
  expect(getButton('下移第 3 项').hasAttribute('disabled')).toBe(true);

  root.querySelector<HTMLButtonElement>('.array-item-toggle')!.click();
  await page.waitForChanges();
  getButton('下移第 1 项').click();
  await page.waitForChanges();
  expect(onFormChange.mock.calls[0][0].detail.formData).toEqual({ items: ['乙', '甲', '丙'] });
  expect(getCollapsedItems()).toEqual([false, true, false]);

  getButton('上移第 2 项').click();
  await page.waitForChanges();
  expect(onFormChange.mock.calls[1][0].detail.formData).toEqual({ items: ['甲', '乙', '丙'] });
  expect(getCollapsedItems()).toEqual([true, false, false]);
  expect(originalItems).toEqual(['甲', '乙', '丙']);

  root.disabled = true;
  await page.waitForChanges();
  expect(Array.from(root.querySelectorAll<HTMLButtonElement>('.array-action--move'))
    .every(button => button.hasAttribute('disabled'))).toBe(true);
  expect(onFormChange).toHaveBeenCalledTimes(2);
});
