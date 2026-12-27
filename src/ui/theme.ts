import { ref } from "vue";
import { savedTheme, saveTheme, showTheme, type Theme } from "./theme-core";

export const theme = ref<Theme>(savedTheme());

export function applyTheme() {
  showTheme(theme.value);
}

export function chooseTheme(chosen: Theme) {
  theme.value = chosen;
  applyTheme();
  saveTheme(chosen);
}
