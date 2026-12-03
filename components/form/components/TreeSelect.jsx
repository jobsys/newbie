import { TreeSelect } from "antdv-next";
import { genPixel } from "../../../utils/style.js";
import { placeholder, resolveSelectorState } from "../utils.js";

/**
 * 树选择器
 *
 * @param {NewbieFormItemConfig} item 字段配置
 * @param {Object} submitForm Form 数据
 * @param {Object} [itemState] 字段响应式状态
 * @return {JSX.Element}
 */
const render = (item, submitForm, itemState) => {
  const { rawOptions: options, isLoading, isDisabled, slots } = resolveSelectorState(
    item,
    submitForm,
    itemState
  );

  return (
    <TreeSelect
      v-model:value={submitForm[item.key]}
      treeData={options}
      treeDefaultExpandAll
      treeNodeFilterProp="label"
      showSearch
      allowClear
      placeholder={placeholder(item, "select")}
      popupMatchSelectWidth={!item.width}
      style={item.style || (item.width ? { width: genPixel(item.width) } : {})}
      class={{ readonly: item.readonly, ...item.class }}
      {...item.defaultProps}
      disabled={isDisabled}
      loading={isLoading}
    >
      {slots}
    </TreeSelect>
  );
};

export default render;
