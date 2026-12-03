import { Cascader } from "antdv-next";
import { isArray, isNumber, isString } from "lodash-es";
import { genPixel } from "../../../utils/style.js";
import { useFindParentValues } from "../../../hooks/index.js";
import { placeholder, resolveSelectorState } from "../utils.js";

/**
 * 级联选择器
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

  // 如果是数字或者字符串，则尝试从 options 中查找父级路径；
  // 异步选项尚未加载完成时不覆盖标量原值，避免回显值在等待期间丢失
  const currentValue = submitForm[item.key];
  if (
    !isLoading &&
    options.length > 0 &&
    (isNumber(currentValue) || (isString(currentValue) && currentValue !== ""))
  ) {
    const parentValues = useFindParentValues(
      options,
      currentValue,
      item.defaultProps?.fieldNames
    );
    if (parentValues.length > 0) {
      submitForm[item.key] = parentValues;
    }
  }

  return (
    <Cascader
      value={isArray(submitForm[item.key]) ? submitForm[item.key] : []}
      onUpdate:value={val => (submitForm[item.key] = val)}
      allowClear
      options={options}
      changeOnSelect
      showSearch={{
        filter(inputValue, path) {
          return path.some(option => {
            return (
              option.label && option.label.toLowerCase().indexOf(inputValue.toLowerCase()) > -1
            );
          });
        },
      }}
      placeholder={placeholder(item, "select")}
      style={item.style || { width: genPixel(item.width || "200px") }}
      class={{ readonly: item.readonly, ...item.class }}
      {...item.defaultProps}
      disabled={isDisabled}
      loading={isLoading}
    >
      {slots}
    </Cascader>
  );
};

export default render;
