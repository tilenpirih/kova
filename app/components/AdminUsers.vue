<script setup lang="ts">
import { mdiShieldCheckOutline } from '@mdi/js'

const me = useUser()
const { data: users, refresh } = await useFetch('/api/admin/users')
const error = ref('')
const form = reactive({ name: '', email: '', password: '' })

async function setAdmin(id: number, isAdmin: boolean) {
  await $fetch(`/api/admin/users/${id}`, { method: 'PATCH', body: { isAdmin } }).catch(e => error.value = errorMessage(e))
  await refresh()
}
async function create() {
  error.value = ''
  try {
    await $fetch('/api/auth/register', { method: 'POST', body: form })
    Object.assign(form, { name: '', email: '', password: '' })
    await refresh()
  }
  catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
    <v-table class="hairline rounded-lg">
      <thead>
        <tr>
          <th>User</th><th>Email</th><th>Repos</th><th>2FA</th><th>Joined</th><th>Admin</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="u in users" :key="u.id">
          <td>
            <nuxt-link :to="`/${u.name}`" class="text-primary flex items-center gap-2">
              <user-avatar :name="u.name" :size="24" :tooltip="false" />{{ u.name }}
            </nuxt-link>
          </td>
          <td>{{ u.email }}</td>
          <td>{{ u.repos }}</td>
          <td><v-icon v-if="u.twoFactor" :icon="mdiShieldCheckOutline" color="success" size="18" aria-label="On" /></td>
          <td>{{ timeAgo(u.createdAt) }}</td>
          <td>
            <v-switch :model-value="u.isAdmin" :disabled="u.id === me?.id" hide-details density="compact" @update:model-value="(v: boolean | null) => setAdmin(u.id, !!v)" />
          </td>
        </tr>
      </tbody>
    </v-table>
    <v-card variant="outlined" class="border-outline-variant" title="Add a user" subtitle="Works while sign-up is closed, too.">
      <v-form class="flex flex-wrap gap-2 px-4 pb-4" @submit.prevent="create">
        <v-text-field v-model="form.name" label="Username" hide-details density="compact" class="min-w-48" />
        <v-text-field v-model="form.email" label="Email" type="email" hide-details density="compact" class="min-w-56" />
        <v-text-field v-model="form.password" label="Password" type="password" hide-details density="compact" class="min-w-48" />
        <v-btn type="submit" color="primary" text="Add user" />
      </v-form>
    </v-card>
  </div>
</template>
