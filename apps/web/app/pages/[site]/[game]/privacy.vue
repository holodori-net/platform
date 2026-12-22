<script setup lang="ts">
import { privacyPolicy } from '~/utils/legal-privacy';

const { t } = useSite();
const preview = useShareText();
useShareMeta(() => ({
  description: preview('privacy.description'),
  title: t('footer.privacy'),
}));
</script>

<template>
  <LegalPage :document="privacyPolicy" />
</template>
