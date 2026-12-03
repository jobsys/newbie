import { Select } from "antdv-next";
import { isNumber, isString } from "lodash-es";
import { genPixel } from "../../../utils/style.js";
import { placeholder, resolveSelectorState } from "../utils.js";

/**
 * 选择框
 *
 * @param {NewbieFormItemConfig} item 字段配置
 * @param {Object} submitForm Form 数据
 * @param {Object} [itemState] 字段响应式状态
 * @return {JSX.Element}
 */
const render = (item, submitForm, itemState) => {
  const { rawOptions, isLoading, isDisabled, slots } = resolveSelectorState(
    item,
    submitForm,
    itemState
  );
  const options = rawOptions.map(op =>
    isString(op) || isNumber(op) ? { value: op, label: op } : op
  );

  return (
    <Select
      v-model:value={submitForm[item.key]}
      options={options}
      allowClear
      placeholder={placeholder(item, "select")}
      popupMatchSelectWidth={!item.width}
      showSearch={true}
      optionFilterProp={"label"}
      style={item.style || (item.width ? { width: genPixel(item.width) } : {})}
      class={{ readonly: item.readonly, ...item.class }}
      {...item.defaultProps}
      disabled={isDisabled}
      loading={isLoading}
    >
      {slots}
    </Select>
  );
};

export default render;
