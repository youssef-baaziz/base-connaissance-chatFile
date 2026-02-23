"use client"

import { ChatbotUISVG } from "@/components/icons/chatbotui-svg"
import { IconArrowRight } from "@tabler/icons-react"
import { useTheme } from "next-themes"
import Link from "next/link"

export default function HomePage({ params }: { params: { locale: string } }) {
  const { theme } = useTheme()
  const locale = params.locale

  return (
    <div className="flex size-full flex-col items-center justify-center">
      <div>
        <ChatbotUISVG theme={theme === "dark" ? "dark" : "light"} scale={0.3} />
      </div>

      <div className="mt-2 text-4xl font-bold">AiCOLYTE Connaissance</div>

      <Link
        className="mt-4 flex w-[280px] items-center justify-center rounded-md bg-blue-500 p-2 font-semibold"
        href={`/${locale}/login`}
      >
        Commencer à discuter
        <IconArrowRight className="ml-1" size={20} />
      </Link>
    </div>
  )
}
