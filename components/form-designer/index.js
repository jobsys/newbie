import _NewbieFormDesigner from "./NewbieFormDesigner.jsx";
import withInstall from "../../utils/withInstall";

export const NewbieFormDesigner = withInstall(_NewbieFormDesigner);
export {
	registerFormDesignerPropExtension,
	unregisterFormDesignerPropExtension,
	registerFormDesignerOptionExtension,
	unregisterFormDesignerOptionExtension,
	registerFormDesignerWidgets,
	unregisterFormDesignerWidgets,
	clearFormDesignerRegistry,
} from "./registry.js";
export default NewbieFormDesigner;
