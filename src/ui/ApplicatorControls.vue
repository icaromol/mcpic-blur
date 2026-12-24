<script setup lang="ts">
import { MAX_INTENSITY, MIN_INTENSITY } from "../core/intensity";
import { useTranslation } from "../i18n";
import type { Applicator } from "./editor";
import { intensity as intensityIcon } from "./icons";
import SliderCard from "./SliderCard.vue";

const { t, n } = useTranslation();

const applicator = defineModel<Applicator>("applicator", { required: true });
const intensity = defineModel<number>("intensity", { required: true });

const applicators: Applicator[] = ["solid", "brush", "spray"];
</script>

<template>
  <div class="box">
    <div class="applicators" role="radiogroup" :aria-label="t('toolbar.applicator')">
      <label v-for="id in applicators" :key="id" class="applicator" :class="{ selected: applicator === id }">
        <input v-model="applicator" type="radio" name="applicator" :value="id" />
        {{ t(`toolbar.${id}`) }}
      </label>
    </div>
    <SliderCard id="intensity" v-model="intensity" :icon="intensityIcon" :label="t('toolbar.intensity')" :value="n(intensity)" :min="MIN_INTENSITY" :max="MAX_INTENSITY" />
  </div>
</template>

<style scoped>
.applicators {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.applicator {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 44px;
  padding: 6px 4px;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  background: var(--surface);
  font-size: 0.8rem;
  text-align: center;
  cursor: pointer;
}

.applicator.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  box-shadow: inset 0 0 0 0.5px var(--accent);
  color: var(--accent);
  font-weight: 700;
}

.applicator input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.applicator:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
