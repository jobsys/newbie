import {
  Button,
  Modal,
  Popconfirm,
  Switch,
  Table,
  TableSummaryCell,
  TableSummaryRow,
  Tag,
} from "antdv-next";
import { computed, toRef } from "vue";
import { PlusOutlined } from "@antdv-next/icons";
import { initItemDefaultValue } from "../utils";
import NewbieModal from "../../modal/NewbieModal.jsx";
import { cloneDeep, isArray, isFunction, isNumber, isString } from "lodash-es";
import {
  useFindLabelsInValues,
  useI18nJoin,
  useLabelFromOptionsValue,
  useDayjs,
  useTimeDayjs,
} from "../../../hooks";
import { renderTableImage } from "../../table/helpers.jsx";
import { useLocale } from "../../../hooks/i18n.js";
// 显式引入，避免按需引入时被 JSX 编译成 resolveComponent("NewbieForm") 而解析失败。
// 这里与 NewbieForm → Layout → FormItem → components/index.js → Group 形成循环依赖，
// 但只在 render 内引用（函数调用期才取值），ESM 的 live binding 可以安全处理。
import NewbieForm from "../NewbieForm.jsx";

/**
 * 渲染表单组
 *
 * @param {NewbieFormItemConfig} item 字段配置
 * @param {Object} submitForm Form 数据
 * @param itemState
 * @param {Object} context 组件上下文
 * @return {*|JSX.Element}
 */
const render = (item, submitForm, itemState, context) => {
  const { t } = useLocale();
  if (!Object.keys(itemState).length) {
    itemState.editFormRef = null;
    itemState.showEditModal = false;
    itemState.editIndex = -1;
    itemState.editFormData = {};
  }

  const editFormRef = toRef(itemState, "editFormRef");

  const { provider } = context;
  const uploaderProvider = provider.uploaderProvider;

  let childrenItems = item.children;

  if (isFunction(item.children)) {
    childrenItems = item.children({ submitForm });
  }

  const dataColumns = childrenItems
    .filter(child => !child.invisible) // 有的不用在 table 中显示
    .map(child => ({
      // rangeKeys 的值存在两个字段中，记录里没有区间 key 本身，取起始字段作为数据列
      dataIndex: child.rangeKeys?.[0] || child.key,
      title: child.title,
      width: child.width,
      key: child.key,
      item: child, // 将子项的配置传递给子组件，用于自定义渲染
      ...child.cellProps,
    }));

  const operations = {
    title: t("common.actions"),
    dataIndex: "operations",
    align: "center",
    fixed: "right",
    width: 120 + (item.childrenOperations?.length || 0) * 60,
  };

  const columns = item.disabled || item.readonly ? [...dataColumns] : [...dataColumns, operations];

  const dataSource = computed(() => submitForm[item.key] || []);

  const onEdit = (currentItem, index) => {
    if (!currentItem) {
      let extractFormData = {};
      childrenItems.forEach(child => {
        extractFormData[child.key] = initItemDefaultValue(child, {}, {}, { uploaderProvider });
      });
      itemState.editFormData = extractFormData;
      itemState.editIndex = -1;
    } else {
      itemState.editFormData = currentItem;
      itemState.editIndex = index;
    }

    itemState.showEditModal = true;
  };

  const onSubmitEditItem = ({ formatForm }) => {
    if (itemState.editIndex === -1) {
      submitForm[item.key].push(formatForm);
    } else {
      submitForm[item.key][itemState.editIndex] = formatForm;
    }
    itemState.showEditModal = false;
    return false;
  };

  const onBeforeCloseEditModal = () => {
    return new Promise(resolve => {
      if (editFormRef.value?.isDirty()) {
        Modal.confirm({
          content: t("common.cancel-confirm"),
          okText: t("common.confirm"),
          cancelText: t("common.cancel"),
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      } else {
        resolve(true);
      }
    });
  };

  const onDelete = index => {
    submitForm[item.key].splice(index, 1);
  };

  return (
    <div>
      <Table
        columns={columns}
        dataSource={dataSource.value}
        pagination={false}
        bordered={true}
        size="small"
      >
        {{
          bodyCell: ({ column, record, index }) => {
            // 可以在这里根据 column.item.type 对单元格进行通用性定制化渲染
            // 如果需要对单元格进行定制化渲染，可以在表单项的 cellProps 中使用 customRender 函数进行渲染
            // column.item 为该单元格对应的表单项配置
            if (column.item?.type === "select") {
              let options =
                (isFunction(column.item?.options)
                  ? column.item.options({
                      submitForm,
                      record,
                    })
                  : column.item.options) || [];
              if (!options.length) {
                return <span>{record[column.item.key] ?? ""}</span>;
              }
              options = options.map(op =>
                isString(op) || isNumber(op) ? { value: op, label: op } : op
              );
              return <span>{useLabelFromOptionsValue(record[column.item.key], options)}</span>;
            } else if (column.item?.type === "switch") {
              const options = column.item.options || [t("common.yes"), t("common.no")];

              /**
               * Group 内嵌在一个 FormItem 内，antdv-next 不再自动收集
               * 未声明 name 的子控件，因此这里不需要额外的 FormItemRest 包裹
               */
              return (
                <Switch
                  v-model:checked={record[column.item.key]}
                  disabled={true}
                  checkedChildren={options[0]}
                  unCheckedChildren={options[1]}
                  {...column.item.defaultProps}
                ></Switch>
              );
            } else if (column.item?.type === "tree-select") {
              const options =
                (isFunction(column.item?.options)
                  ? column.item.options({
                      submitForm,
                      record,
                    })
                  : column.item.options) || [];
              if (!options.length) {
                const rawVal = record[column.item.key];
                return <span>{isArray(rawVal) ? rawVal.join(", ") : (rawVal ?? "")}</span>;
              }

              let value = cloneDeep(record[column.item.key]);

              if (!isArray(value)) {
                value = [value];
              }

              const labels = useFindLabelsInValues(
                options,
                value,
                column.item?.defaultProps?.fieldNames || null
              );

              return <span>{labels.join(", ")}</span>;
            } else if (column.item?.type === "tag") {
              return record[column.item.key]?.map(tag => <Tag color={"blue"}>{tag}</Tag>);
            } else if (column.item?.type === "uploader") {
              return (
                <div class={"flex justify-center"}>{renderTableImage(record[column.item.key])}</div>
              );
            } else if (column.item?.type === "time" || column.item?.type === "date") {
              const defaultProps = column.item?.defaultProps || {};
              const format =
                defaultProps.format ||
                (column.item?.type === "time"
                  ? "HH:mm:ss"
                  : defaultProps.showTime
                    ? "YYYY-MM-DD HH:mm:ss"
                    : "YYYY-MM-DD");

              /** 纯时间字符串（如 08:00）需补齐日期再解析，否则会显示 Invalid Date */
              const formatValue = raw => {
                if (raw === null || raw === undefined || raw === "") {
                  return "";
                }
                const parsed =
                  column.item?.type === "time" ? useTimeDayjs(raw) : useDayjs(raw);
                if (parsed?.isValid()) {
                  return parsed.format(format);
                }
                return isString(raw) ? raw : "";
              };

              // rangeKeys 的区间值存在两个字段中，需合并后再展示；
              // 老数据可能只有区间 key 本身，此时回退到 record[column.item.key]
              const isRange = defaultProps.type === "range";
              const rangeValue = isRange ? column.item.rangeKeys?.map(key => record[key]) : null;
              const hasRangeValue =
                isArray(rangeValue) &&
                rangeValue.some(range_item => range_item !== null && range_item !== undefined && range_item !== "");

              const value = hasRangeValue ? rangeValue : record[column.item.key];

              if (isRange) {
                if (!isArray(value) || !value.length) {
                  return null;
                }

                const display = value.map(formatValue);

                if (!display.some(Boolean)) {
                  return null;
                }

                return (
                  <span>
                    {display[0]} - {display[1]}
                  </span>
                );
              }

              if (isArray(value)) {
                return null;
              }

              return <span>{formatValue(value)}</span>;
            }

            if (column.dataIndex === "operations") {
              const actions = [
                <Button type={"text"} size={"small"} onClick={() => onEdit(record, index)}>
                  {{ default: () => t("common.edit") }}
                </Button>,
              ];

              item.childrenOperations?.forEach(op => {
                actions.push(
                  <Button
                    type={"text"}
                    size={"small"}
                    onClick={() => op.action({ column, record, index })}
                  >
                    {{ default: () => op.name }}
                  </Button>
                );
              });

              actions.push(
                <Popconfirm title={t("common.delete-confirm")} onConfirm={() => onDelete(index)}>
                  {{
                    default: () => (
                      <Button type={"text"} size={"small"}>
                        {{ default: () => t("common.delete") }}
                      </Button>
                    ),
                  }}
                </Popconfirm>
              );

              return <div class={"table-actions-wrapper"}> {actions} </div>;
            }
          },

          summary: () =>
            item.disabled || item.readonly ? null : (
              <TableSummaryRow>
                {{
                  default: () => (
                    <TableSummaryCell colSpan={columns.length}>
                      {{
                        default: () => (
                          <Button icon={<PlusOutlined />} block onClick={() => onEdit(false)}>
                            {{ default: () => useI18nJoin(t("common.add"), item.title) }}
                          </Button>
                        ),
                      }}
                    </TableSummaryCell>
                  ),
                }}
              </TableSummaryRow>
            ),
        }}
      </Table>

      <NewbieModal
        v-model:visible={itemState.showEditModal}
        type={"drawer"}
        title={useI18nJoin(t("common.edit"), item.title)}
        beforeClose={onBeforeCloseEditModal}
      >
        <NewbieForm
          ref={editFormRef}
          form={childrenItems}
          closable={false}
          buttonsInFooter={true}
          data={itemState.editFormData}
          beforeSubmit={onSubmitEditItem}
          onClose={async () => {
            itemState.showEditModal = !(await onBeforeCloseEditModal());
          }}
        ></NewbieForm>
      </NewbieModal>
    </div>
  );
};

export default render;
