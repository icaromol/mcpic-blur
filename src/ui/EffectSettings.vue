<script setup lang="ts">
import { computed } from "vue";
import { type EffectId, effectCatalog } from "../core/effect-catalog";
import { useTranslation } from "../i18n";
import { angle as angleIcon } from "./icons";
import SliderCard from "./SliderCard.vue";

const { t, n } = useTranslation();
const props = defineProps<{ effect: EffectId }>();
const angle = defineModel<number>("angle", { required: true });

const hasAngle = computed(() => effectCatalog[props.effect].hasAngle);
</script>

<template>
  <div v-if="hasAngle" class="box">
    <SliderCard
      id="angle"
      v-model="angle"
      :icon="angleIcon"
      :label="t('toolbar.angle')"
      :value="t('toolbar.angleValue', { angle: n(angle) })"
      :min="0"
      :max="180"
    />
  </div>
</template>
