import { ChatbotUIContext } from "@/context/context"
import { Tables } from "@/supabase/types"
import { ContentType } from "@/types"
import { FC, useContext } from "react"
import { SIDEBAR_WIDTH } from "../ui/dashboard"
import { TabsContent } from "../ui/tabs"
import { WorkspaceSwitcher } from "../utility/workspace-switcher"
import { WorkspaceSettings } from "../workspace/workspace-settings"
import { SidebarContent } from "./sidebar-content"

import { WithTooltip } from "../ui/with-tooltip"
import { ProfileSettings } from "../utility/profile-settings"
import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "@/components/ui/popover"
import { Button } from "../ui/button"
import { IconLogout, IconUser } from "@tabler/icons-react"
import { supabase } from "@/lib/supabase/browser-client"
import { SIDEBAR_ICON_SIZE } from "../sidebar/sidebar-switcher"
interface SidebarProps {
  contentType: ContentType
  showSidebar: boolean
}

export const Sidebar: FC<SidebarProps> = ({ contentType, showSidebar }) => {
  const {
    folders,
    chats,
    presets,
    prompts,
    files,
    collections,
    assistants,
    tools,
    models
  } = useContext(ChatbotUIContext)

  const chatFolders = folders.filter(folder => folder.type === "chats")
  const presetFolders = folders.filter(folder => folder.type === "presets")
  const promptFolders = folders.filter(folder => folder.type === "prompts")
  const filesFolders = folders.filter(folder => folder.type === "files")
  const collectionFolders = folders.filter(
    folder => folder.type === "collections"
  )
  const assistantFolders = folders.filter(
    folder => folder.type === "assistants"
  )
  const toolFolders = folders.filter(folder => folder.type === "tools")
  const modelFolders = folders.filter(folder => folder.type === "models")

  const router = useRouter()
  const [open, setOpen] = useState(false)

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.push("/login")
    router.refresh()
    return
  }
  const renderSidebarContent = (
    contentType: ContentType,
    data: any[],
    folders: Tables<"folders">[]
  ) => {
    return (
      <SidebarContent contentType={contentType} data={data} folders={folders} />
    )
  }

  return (
    <TabsContent
      className="m-0 w-full space-y-2"
      style={{
        // Sidebar - SidebarSwitcher
        minWidth: showSidebar ? `calc(${SIDEBAR_WIDTH}px - 0px)` : "0px",
        maxWidth: showSidebar ? `calc(${SIDEBAR_WIDTH}px - 0px)` : "0px",
        width: showSidebar ? `calc(${SIDEBAR_WIDTH}px - 0px)` : "0px"
      }}
      value={contentType}
    >
      <div className="flex h-full flex-col p-3">
        <div className="flex items-center border-b-2 pb-2">
          {/* <WorkspaceSwitcher /> */}
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger className="flex w-full cursor-pointer items-center justify-between rounded-md p-1 hover:opacity-70">
              <IconUser size={SIDEBAR_ICON_SIZE} />
            </PopoverTrigger>
            <PopoverContent className="p-1">
              <Button
                tabIndex={-1}
                className="flex items-center text-xs"
                size="sm"
                onClick={handleSignOut}
              >
                <IconLogout className="mr-1" size={16} />
                Logout
              </Button>
            </PopoverContent>
          </Popover>
          {/* <Popover open={open} onOpenChange={setOpen}>
            <WithTooltip
              display={<div>Paramètres du profil</div>}
              trigger={
                <PopoverTrigger className="border-input flex h-[36px] w-full cursor-pointer items-center justify-between rounded-md border px-2 py-1 hover:opacity-50">
                  <Button size="icon" variant="ghost">
                    <IconUser size={SIDEBAR_ICON_SIZE} />
                  </Button>
                </PopoverTrigger>
              }
            />
            <PopoverContent className="p-2">
              <div className="space-y-1">
                <Button
                  tabIndex={-1}
                  className="text-xs"
                  size="sm"
                  onClick={handleSignOut}
                >
                  <IconLogout className="mr-1" size={20} />
                  Logout
                </Button>
              </div>
            </PopoverContent>
          </Popover> */}
          {/* <WithTooltip
            display={<div>Paramètres du profil</div>}
            trigger={<ProfileSettings />}
          /> */}
          {/* <WorkspaceSettings /> */}
        </div>

        {(() => {
          switch (contentType) {
            case "chats":
              return renderSidebarContent("chats", chats, chatFolders)

            case "presets":
              return renderSidebarContent("presets", presets, presetFolders)

            case "prompts":
              return renderSidebarContent("prompts", prompts, promptFolders)

            case "files":
              return renderSidebarContent("files", files, filesFolders)

            case "collections":
              return renderSidebarContent(
                "collections",
                collections,
                collectionFolders
              )

            case "assistants":
              return renderSidebarContent(
                "assistants",
                assistants,
                assistantFolders
              )

            case "tools":
              return renderSidebarContent("tools", tools, toolFolders)

            case "models":
              return renderSidebarContent("models", models, modelFolders)

            default:
              return null
          }
        })()}
      </div>
    </TabsContent>
  )
}
