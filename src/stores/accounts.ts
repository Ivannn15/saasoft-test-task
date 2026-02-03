import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import type { Account, AccountType, Label } from '../types/accounts';

const STORAGE_KEY = 'accounts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isAccountType = (value: unknown): value is AccountType =>
  value === 'LDAP' || value === 'LOCAL';

const normalizeLabel = (value: unknown): Label | null => {
  if (!isRecord(value)) {
    return null;
  }

  if (typeof value.text !== 'string') {
    return null;
  }

  return { text: value.text };
};

const generateId = (): string => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `acc_${Date.now()}_${Math.random().toString(16).slice(2)}`;
};

const normalizeAccount = (value: unknown): Account | null => {
  if (!isRecord(value)) {
    return null;
  }

  const id = typeof value.id === 'string' ? value.id : generateId();
  const type: AccountType = isAccountType(value.type) ? value.type : 'LOCAL';
  const labels = Array.isArray(value.labels)
    ? value.labels.map(normalizeLabel).filter((label): label is Label => Boolean(label))
    : [];
  const login = typeof value.login === 'string' ? value.login : '';
  const rawPassword = typeof value.password === 'string' ? value.password : null;
  const password = type === 'LDAP' ? null : rawPassword ?? '';

  return { id, labels, type, login, password };
};

const loadAccounts = (): Account[] => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return [];
    }

    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .map(normalizeAccount)
      .filter((account): account is Account => Boolean(account));
  } catch {
    return [];
  }
};

export const useAccountsStore = defineStore('accounts', () => {
  const accounts = ref<Account[]>(loadAccounts());

  const addAccount = (): void => {
    accounts.value.push({
      id: generateId(),
      labels: [],
      type: 'LOCAL',
      login: '',
      password: '',
    });
  };

  const removeAccount = (id: string): void => {
    accounts.value = accounts.value.filter((account) => account.id !== id);
  };

  const saveAccount = (updated: Account): void => {
    const index = accounts.value.findIndex((account) => account.id === updated.id);
    if (index === -1) {
      return;
    }

    accounts.value[index] = {
      ...updated,
      password: updated.type === 'LDAP' ? null : updated.password ?? '',
    };
  };

  watch(
    accounts,
    (value) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      } catch {
        // Ignore storage write errors (e.g. private mode, quota exceeded).
      }
    },
    { deep: true }
  );

  return {
    accounts,
    addAccount,
    removeAccount,
    saveAccount,
  };
});
