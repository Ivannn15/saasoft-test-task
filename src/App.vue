<template>
  <div class="app">
    <div class="header">
      <h1 class="title">Учетные записи</h1>
      <el-button class="add-button" type="primary" circle @click="handleAdd">
        <el-icon><Plus /></el-icon>
      </el-button>
    </div>

    <el-alert
      class="hint"
      type="info"
      show-icon
      :closable="false"
      title="Для указания нескольких меток для одной пары логин/пароль используйте разделитель ;"
    />

    <div class="board">
      <div class="table-head">
        <div>Метки</div>
        <div>Тип записи</div>
        <div>Логин</div>
        <div>Пароль</div>
        <div></div>
      </div>

      <div v-if="accounts.length === 0" class="row">
        <div class="password-placeholder">Добавьте первую запись, чтобы начать работу.</div>
      </div>

      <template v-for="row in rows" :key="row.account.id">
        <div v-if="row.draft" class="row">
          <div class="field" :class="{ 'is-invalid': row.draft.errors.labels }">
          <el-input
            v-model="row.draft.labelInput"
            placeholder="Метки"
            :maxlength="MAX_LABEL_LENGTH"
            @blur="validateAndSave(row.account.id)"
          />
          </div>

          <div class="field">
          <el-select
            v-model="row.draft.type"
            placeholder="Тип"
            @change="handleTypeChange(row.account.id)"
          >
            <el-option v-for="option in typeOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
          </div>

          <div class="field" :class="{ 'is-invalid': row.draft.errors.login }">
          <el-input
            v-model="row.draft.login"
            placeholder="Логин"
            :maxlength="MAX_LOGIN_LENGTH"
            @blur="validateAndSave(row.account.id)"
          />
          </div>

          <div class="field" :class="{ 'is-invalid': row.draft.errors.password }">
          <el-input
            v-if="row.draft.type === 'LOCAL'"
            v-model="row.draft.password"
            placeholder="Пароль"
            type="password"
            :maxlength="MAX_PASSWORD_LENGTH"
            show-password
            @blur="validateAndSave(row.account.id)"
          />
          <div v-else class="password-placeholder">Пароль не требуется для LDAP</div>
          </div>

          <div>
            <el-button class="action-button" type="danger" circle @click="handleRemove(row.account.id)">
            <el-icon><Delete /></el-icon>
          </el-button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { Delete, Plus } from '@element-plus/icons-vue';
import { useAccountsStore } from './stores/accounts';
import type { Account, AccountType, Label } from './types/accounts';

const MAX_LABEL_LENGTH = 50;
const MAX_LOGIN_LENGTH = 100;
const MAX_PASSWORD_LENGTH = 100;

type DraftErrors = {
  labels: boolean;
  login: boolean;
  password: boolean;
};

type Draft = {
  labelInput: string;
  type: AccountType;
  login: string;
  password: string;
  errors: DraftErrors;
};

type AccountRow = {
  account: Account;
  draft?: Draft;
};

const typeOptions: Array<{ label: string; value: AccountType }> = [
  { label: 'LDAP', value: 'LDAP' },
  { label: 'Локальная', value: 'LOCAL' },
];

const store = useAccountsStore();
const { accounts } = storeToRefs(store);

const drafts = reactive<Record<string, Draft>>({});

const rows = computed<AccountRow[]>(() =>
  accounts.value.map((account) => ({
    account,
    draft: drafts[account.id],
  }))
);

const formatLabels = (labels: Label[]): string => labels.map((label) => label.text).join('; ');

const parseLabels = (input: string): Label[] =>
  input
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((text) => ({ text }));

const ensureDraft = (account: Account): void => {
  if (drafts[account.id]) {
    return;
  }

  drafts[account.id] = {
    labelInput: formatLabels(account.labels),
    type: account.type,
    login: account.login,
    password: account.password ?? '',
    errors: {
      labels: false,
      login: false,
      password: false,
    },
  };
};

const syncDraft = (account: Account): void => {
  const draft = drafts[account.id];
  if (!draft) {
    return;
  }

  draft.labelInput = formatLabels(account.labels);
  draft.type = account.type;
  draft.login = account.login;
  draft.password = account.password ?? '';
};

watch(
  accounts,
  (next) => {
    const ids = new Set(next.map((account) => account.id));
    next.forEach((account) => ensureDraft(account));
    Object.keys(drafts).forEach((id) => {
      if (!ids.has(id)) {
        delete drafts[id];
      }
    });
  },
  { immediate: true, deep: true, flush: 'sync' }
);

const validateDraft = (draft: Draft) => {
  const labelsValid = draft.labelInput.length <= MAX_LABEL_LENGTH;
  const loginValid =
    draft.login.trim().length > 0 && draft.login.length <= MAX_LOGIN_LENGTH;
  const passwordValid =
    draft.type === 'LDAP'
      ? true
      : draft.password.trim().length > 0 &&
        draft.password.length <= MAX_PASSWORD_LENGTH;

  return {
    labelsValid,
    loginValid,
    passwordValid,
    isValid: labelsValid && loginValid && passwordValid,
  };
};

const applyErrors = (draft: Draft, validation: ReturnType<typeof validateDraft>) => {
  draft.errors.labels = !validation.labelsValid;
  draft.errors.login = !validation.loginValid;
  draft.errors.password = !validation.passwordValid;
};

const buildAccount = (account: Account, draft: Draft): Account => ({
  ...account,
  labels: parseLabels(draft.labelInput),
  type: draft.type,
  login: draft.login,
  password: draft.type === 'LDAP' ? null : draft.password,
});

const validateAndSave = (id: string): void => {
  const account = accounts.value.find((item) => item.id === id);
  const draft = drafts[id];
  if (!account || !draft) {
    return;
  }

  const validation = validateDraft(draft);
  applyErrors(draft, validation);

  if (!validation.isValid) {
    return;
  }

  const nextAccount = buildAccount(account, draft);
  store.saveAccount(nextAccount);
  syncDraft(nextAccount);
};

const handleTypeChange = (id: string): void => {
  const draft = drafts[id];
  if (!draft) {
    return;
  }

  if (draft.type === 'LDAP') {
    draft.password = '';
    draft.errors.password = false;
  }

  validateAndSave(id);
};

const handleAdd = (): void => {
  store.addAccount();
  const added = accounts.value[accounts.value.length - 1];
  if (added) {
    ensureDraft(added);
  }
};

const handleRemove = (id: string): void => {
  store.removeAccount(id);
};
</script>
