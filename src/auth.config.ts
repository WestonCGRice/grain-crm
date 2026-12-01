import type { NextAuthConfig } from 'next-auth'

export const authConfig = {
  trustHost: true,
  session: { strategy: 'jwt' as const },
  pages: { signIn: '/login' },
  callbacks: {
    session({ session, token }) {
      if (token.id) session.user.id = token.id as string
      const u = session.user as unknown as Record<string, unknown>
      u.totpEnabled = (token.totpEnabled as boolean) ?? false
      u.role = (token.role as string) ?? 'MERCHANDISER'
      u.isAdmin = token.role === 'ADMIN'
      u.accessMerchandising = (token.accessMerchandising as boolean) ?? true
      u.accessAdministration = (token.accessAdministration as boolean) ?? false
      u.accessScaleOperations = (token.accessScaleOperations as boolean) ?? false
      u.accessOperationsPlanning = (token.accessOperationsPlanning as boolean) ?? false
      return session
    },
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user
      const totpEnabled = ((auth?.user as unknown as { totpEnabled?: boolean })?.totpEnabled) ?? false
      const { pathname } = nextUrl

      // Always allow NextAuth's own API routes and our custom auth endpoints
      if (pathname.startsWith('/api/auth')) return true

      // Public text-program endpoints: Twilio's webhook (verified by Twilio's
      // signature) and the website sign-up form
      if (pathname === '/api/twilio/inbound' || pathname === '/api/sms-signup') return true

      // Login page: redirect logged-in users away, allow others
      if (pathname === '/login') {
        if (isLoggedIn) return Response.redirect(new URL('/', nextUrl))
        return true
      }

      // Account setup page is public — invite token is the credential
      if (pathname === '/setup-account') return true

      // Must be logged in for all other routes
      if (!isLoggedIn) return false

      // 2FA setup page: only for users who haven't set up TOTP yet
      if (pathname === '/setup-2fa') {
        return totpEnabled ? Response.redirect(new URL('/', nextUrl)) : true
      }

      // Logged in without TOTP → force to setup
      if (!totpEnabled) {
        return Response.redirect(new URL('/setup-2fa', nextUrl))
      }

      const u = auth?.user as unknown as {
        role?: string; isAdmin?: boolean
        accessMerchandising?: boolean; accessAdministration?: boolean
        accessScaleOperations?: boolean; accessOperationsPlanning?: boolean
      }
      const isAdmin = u?.role === 'ADMIN'
      const access = {
        merchandising: isAdmin || (u?.accessMerchandising ?? true),
        administration: isAdmin || (u?.accessAdministration ?? false),
        scaleOperations: isAdmin || (u?.accessScaleOperations ?? false),
        operationsPlanning: isAdmin || (u?.accessOperationsPlanning ?? false),
      }

      // Hub page — always allowed when logged in
      if (pathname === '/') return true

      // Administration routes
      if (pathname.startsWith('/administration') || pathname.startsWith('/admin')) {
        return access.administration ? true : Response.redirect(new URL('/', nextUrl))
      }

      // Scale operations
      if (pathname.startsWith('/scale-operations')) {
        return access.scaleOperations ? true : Response.redirect(new URL('/', nextUrl))
      }

      // Operations planning
      if (pathname.startsWith('/operations-planning')) {
        return access.operationsPlanning ? true : Response.redirect(new URL('/', nextUrl))
      }

      // All other routes (Merchandising CRM)
      if (!access.merchandising) {
        return Response.redirect(new URL('/', nextUrl))
      }

      return true
    },
  },
  providers: [],
} satisfies NextAuthConfig
