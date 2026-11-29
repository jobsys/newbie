import _NewbieSurvey, {
	resolveStartChapterIndex,
	splitQuestionsIntoChapters,
} from "./NewbieSurvey.jsx";
import withInstall from "../../utils/withInstall";

export * from "./config.js";
export const NewbieSurvey = withInstall(_NewbieSurvey);
export { resolveStartChapterIndex, splitQuestionsIntoChapters };
export default NewbieSurvey;
