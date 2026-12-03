import DefaultTheme from "vitepress/theme";
import ImageModal from "./components/ImageModal.vue";
import PlaygroundNotice from "./components/PlaygroundNotice.vue";
import "./custom.css";
import { h } from "vue";

export default {
  extends: DefaultTheme,
  Layout() {
    return h(DefaultTheme.Layout, null, {
      "doc-before": () => h(PlaygroundNotice),
      "layout-bottom": () => h(ImageModal),
    });
  },
};
