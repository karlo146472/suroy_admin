import { CalendarDays, SearchX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import UserDetails from '../components/users/UserDetails'
import {
  DataTable,
  EmptyState,
  FilterSelect,
  LoadingState,
  Modal,
  PageHeader,
  SearchBar,
  StatusBadge,
  Toolbar,
  type BadgeTone,
  type Column,
} from '../components/ui'
import { fetchUsers, USER_ROLES, type UserRecord, type UserRole } from '../lib/users'

const roleOptions = USER_ROLES.map((r) => ({ value: r, label: r }))

const roleTone: Record<UserRole, BadgeTone> = {
  Admin: 'info',
  Traveler: 'neutral',
}

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

function UserCell({ user }: { user: UserRecord }) {
  return (
    <span className="user-cell">
      <span className="user-cell__avatar" aria-hidden="true">
        {initials(user.name)}
      </span>
      <span className="user-cell__text">
        <strong>{user.name}</strong>
        <span className="user-cell__email">{user.email}</span>
      </span>
    </span>
  )
}

const RoleBadge = ({ role }: { role: UserRole }) => <StatusBadge tone={roleTone[role]}>{role}</StatusBadge>

export default function Users() {
  const [users, setUsers] = useState<UserRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [viewingId, setViewingId] = useState<string | null>(null)

  const loadUsers = useCallback(async () => {
    try {
      setUsers(await fetchUsers())
      setLoadError(null)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load the users. Try again.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchUsers()
      .then((list) => {
        if (!cancelled) setUsers(list)
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Could not load the users. Try again.')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const viewing = users.find((u) => u.id === viewingId) ?? null
  const columns: Column<UserRecord>[] = [
    { key: 'user', header: 'User', render: (u) => <UserCell user={u} /> },
    { key: 'role', header: 'Role', render: (u) => <RoleBadge role={u.role} /> },
    { key: 'registeredAt', header: 'Registered', render: (u) => formatDate(u.registeredAt) },
  ]

  // Newest registrations first (the database already returns them in that order).
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return users.filter(
      (u) => (!role || u.role === role) && (!query || `${u.name} ${u.email}`.toLowerCase().includes(query)),
    )
  }, [users, search, role])

  const clearFilters = () => {
    setSearch('')
    setRole('')
  }

  return (
    <>
      <PageHeader
        title="Users"
        description="People with an account on SUROY: travelers and administrators. New accounts are created when people register in the app."
      />
      <Toolbar>
        <SearchBar value={search} onChange={setSearch} placeholder="Search by name or email..." />
        <FilterSelect label="Role" value={role} options={roleOptions} onChange={setRole} />
        <span className="toolbar__count" aria-live="polite">
          Showing {filtered.length} of {users.length} users
        </span>
      </Toolbar>

      {isLoading ? (
        <LoadingState label="Loading users..." />
      ) : loadError ? (
        <EmptyState
          title="Could not load users"
          description={loadError}
          action={
            <button
              type="button"
              className="btn"
              onClick={() => {
                setIsLoading(true)
                void loadUsers()
              }}
            >
              Try Again
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No users found"
          description="Try a different search or clear the filters."
          action={
            <button type="button" className="btn" onClick={clearFilters}>
              Clear Filters
            </button>
          }
        />
      ) : (
        <>
          <div className="responsive-table">
            <DataTable label="Users" columns={columns} rows={filtered} getRowKey={(u) => u.id} onRowClick={(u) => setViewingId(u.id)} />
          </div>
          <ul className="card-list">
            {filtered.map((u) => (
              <li
                key={u.id}
                className="record-card is-clickable"
                tabIndex={0}
                onClick={() => setViewingId(u.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setViewingId(u.id)
                  }
                }}
              >
                <div className="record-card__head">
                  <UserCell user={u} />
                </div>
                <div className="record-card__row">
                  <RoleBadge role={u.role} />
                  <span className="record-card__meta">
                    <CalendarDays size={14} /> {formatDate(u.registeredAt)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <Modal
        open={viewing !== null}
        title="User Details"
        onClose={() => setViewingId(null)}
        footer={
          <button type="button" className="btn" onClick={() => setViewingId(null)}>
            Close
          </button>
        }
      >
        {viewing && <UserDetails user={viewing} />}
      </Modal>
    </>
  )
}
