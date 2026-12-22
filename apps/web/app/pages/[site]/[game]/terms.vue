<script setup lang="ts">
import { termsOfService } from '~/utils/legal-terms';

const { t } = useSite();
const preview = useShareText();
useShareMeta(() => ({
  description: preview('terms.description'),
  title: t('footer.terms'),
}));
</script>

<template>
  <LegalPage :document="termsOfService" />
</template>
