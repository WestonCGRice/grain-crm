'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Download, MessageSquare, RefreshCw } from 'lucide-react'

type Subscriber = {
  id: string
  farmingEntityName: string | null
  firstName: string
  lastName: string
  phone: string | null
  smsOptIn: boolean
  smsOptInAt: string | null
  smsOptInSource: string | null
  smsOptOutAt: string | null
  riceList: boolean
  cornList: boolean
  soybeanList: boolean
}

type SmsEvent = {
  id: string
  phone: string
  action: 'OPT_IN' | 'OPT_OUT' | 'HELP' | 'INBOUND'
  source: string
  body: string | null
  createdAt: string
  contact: { id: string; firstName: string; lastName: string; farmingEntityName: string | null } | null
}

type Filter = 'SUBSCRIBED' | 'OPTED_OUT' | 'ALL'

const SOURCE_LABEL: Record<string, string> = {
  KEYWORD: 'Texted keyword',
  WEBSITE: 'Website form',
  STAFF: 'Added by staff',
}

const ACTION_BADGE: Record<SmsEvent['action'], { label: string; cls: string }> = {
  OPT_IN: { label: 'Opted in', cls: 'badge-green' },
  OPT_OUT: { label: 'Opted out', cls: 'badge-red' },
  HELP: { label: 'Help', cls: 'badge-blue' },
  INBOUND: { label: 'Reply', cls: 'badge-gray' },
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

function displayName(c: { firstName: string; lastName: string; farmingEntityName: string | null }) {
  const name = `${c.firstName} ${c.lastName}`.trim()
  return name || c.farmingEntityName || ''
}

function lists(s: Subscriber): string {
  return [s.riceList && 'Rice', s.cornList && 'Corn', s.soybeanList && 'Soybeans'].filter(Boolean).join(', ')
}

function csvCell(v: string) {
  return `"${v.replace(/"/g, '""')}"`
}

function exportCSV(rows: Subscriber[]) {
  const headers = ['Name', 'Farm Name', 'Phone', 'Status', 'Opted In', 'Opt-In Source', 'Opted Out', 'Lists']
  const lines = [
    headers.join(','),
    ...rows.map((r) => [
      displayName({ ...r, farmingEntityName: null }),
      r.farmingEntityName ?? '',
      r.phone ?? '',
      r.smsOptIn ? 'Subscribed' : 'Opted out',
      fmtDate(r.smsOptInAt),
      r.smsOptInSource ? SOURCE_LABEL[r.smsOptInSource] ?? r.smsOptInSource : '',
      r.smsOptIn ? '' : fmtDate(r.smsOptOutAt),
      lists(r),
    ].map(csvCell).join(',')),
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'text-subscribers.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export default function SmsSubscribersPage() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([])
  const [events, setEvents] = useState<SmsEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('SUBSCRIBED')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/sms-subscribers')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed to load')
      setSubscribers(data.contacts)
      setEvents(data.events)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const subscribedCount = subscribers.filter((s) => s.smsOptIn).length
  const optedOutCount = subscribers.length - subscribedCount
  const rows = subscribers.filter((s) =>
    filter === 'ALL' ? true : filter === 'SUBSCRIBED' ? s.smsOptIn : !s.smsOptIn)

  const FILTERS: { key: Filter; label: string }[] = [
    { key: 'SUBSCRIBED', label: `Subscribed (${subscribedCount})` },
    { key: 'OPTED_OUT', label: `Opted out (${optedOutCount})` },
    { key: 'ALL', label: `All (${subscribers.length})` },
  ]

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Text Subscribers</h1>
          <p className="page-subtitle">
            Farmers signed up for cash grain offer texts. Send offers from{' '}
            <Link href="/commodity-list" className="underline">Origination Commodity Lists</Link>.
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary flex items-center gap-2" onClick={load} disabled={loading}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button
            className="btn-secondary flex items-center gap-2"
            onClick={() => exportCSV(rows)}
            disabled={rows.length === 0}
          >
            <Download size={15} /> Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 text-sm px-3 py-2 rounded-md bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}

      <div className="flex gap-6 items-start">
        <div className="flex-1 min-w-0">
          <div className="flex gap-1 mb-5 border-b border-gray-200">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`px-5 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
                  filter === f.key
                    ? 'border-[#1d2c3f] text-[#1d2c3f]'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="table-container">
            {loading ? (
              <div className="p-12 text-center text-gray-400">Loading…</div>
            ) : rows.length === 0 ? (
              <div className="p-12 text-center text-gray-400">No one here yet.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th>Opted In</th>
                    <th>Source</th>
                    <th>Lists</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <td className="font-medium text-gray-800">
                        <Link href={`/contacts/${s.id}`} className="hover:text-[#1d2c3f] hover:underline">
                          {displayName(s) || <span className="text-gray-400 font-normal">No name yet</span>}
                        </Link>
                        {s.farmingEntityName && displayName({ ...s, farmingEntityName: null }) && (
                          <div className="text-xs text-gray-400">{s.farmingEntityName}</div>
                        )}
                      </td>
                      <td>{s.phone ?? <span className="text-gray-400">—</span>}</td>
                      <td>
                        {s.smsOptIn
                          ? <span className="badge badge-green text-xs">Subscribed</span>
                          : <span className="badge badge-red text-xs" title={`Opted out ${fmtDate(s.smsOptOutAt)}`}>Opted out</span>}
                      </td>
                      <td className="text-sm text-gray-600">{fmtDate(s.smsOptInAt)}</td>
                      <td className="text-sm text-gray-600">
                        {s.smsOptInSource ? SOURCE_LABEL[s.smsOptInSource] ?? s.smsOptInSource : <span className="text-gray-400">Not recorded</span>}
                      </td>
                      <td className="text-sm text-gray-600">{lists(s) || <span className="text-gray-400">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="w-80 flex-shrink-0">
          <div className="card">
            <div className="flex items-center gap-2 mb-3">
              <MessageSquare size={15} className="text-gray-500" />
              <h2 className="text-sm font-semibold text-gray-900">Recent Activity</h2>
            </div>
            {loading ? (
              <p className="text-xs text-gray-400 py-4 text-center">Loading…</p>
            ) : events.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">No sign-ups, opt-outs or replies yet.</p>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {events.map((e) => (
                  <div key={e.id} className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                    <div className="flex items-center justify-between mb-1">
                      <span className={`badge ${ACTION_BADGE[e.action]?.cls ?? 'badge-gray'} text-xs`}>
                        {ACTION_BADGE[e.action]?.label ?? e.action}
                      </span>
                      <span className="text-xs text-gray-400">{fmtDate(e.createdAt)}</span>
                    </div>
                    <p className="text-xs text-gray-700">
                      {e.contact && displayName(e.contact)
                        ? <Link href={`/contacts/${e.contact.id}`} className="font-medium hover:underline">{displayName(e.contact)}</Link>
                        : e.phone}
                      {e.action !== 'INBOUND' && <span className="text-gray-400"> · {SOURCE_LABEL[e.source] ?? e.source}</span>}
                    </p>
                    {e.body && e.source !== 'WEBSITE' && (
                      <p className="text-xs text-gray-600 mt-1 italic">&ldquo;{e.body}&rdquo;</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
