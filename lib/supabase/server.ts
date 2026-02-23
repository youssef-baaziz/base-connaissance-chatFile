import { createServerClient, type CookieOptions } from "@supabase/ssr"
import { cookies } from "next/headers"

export const createClient = (cookieStore: ReturnType<typeof cookies>) => {
  console.log("Creating Supabase client with provided cookie store", {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  })
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          const value = cookieStore.get(name)?.value
          console.log(`[Supabase Cookie] GET: ${name} => ${value}`)
          return value
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            console.log(`[Supabase Cookie] SET: ${name} = ${value}`, options)
            cookieStore.set({ name, value, ...options })
          } catch (error) {
            console.error(`[Supabase Cookie] SET ERROR for ${name}:`, error)
            // The `set` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            console.log(`[Supabase Cookie] REMOVE: ${name}`, options)
            cookieStore.set({ name, value: "", ...options })
          } catch (error) {
            console.error(`[Supabase Cookie] REMOVE ERROR for ${name}:`, error)
            // The `delete` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        }
      }
    }
  )
}
