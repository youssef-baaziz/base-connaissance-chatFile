import { ChatbotUIContext } from "@/context/context"
import useHotkey from "@/lib/hooks/use-hotkey"
import { LLM_LIST } from "@/lib/models/llm/llm-list"
import { cn } from "@/lib/utils"
import {
  IconBolt,
  IconCirclePlus,
  IconPlayerStopFilled,
  IconSend,
  IconLoader2
} from "@tabler/icons-react"
import Image from "next/image"
import { FC, useContext, useEffect, useRef, useState, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Input } from "../ui/input"
import { TextareaAutosize } from "../ui/textarea-autosize"
import { ChatCommandInput } from "./chat-command-input"
import { ChatFilesDisplay } from "./chat-files-display"
import { useChatHandler } from "./chat-hooks/use-chat-handler"
import { useChatHistoryHandler } from "./chat-hooks/use-chat-history"
import { usePromptAndCommand } from "./chat-hooks/use-prompt-and-command"
import { useSelectFileHandler } from "./chat-hooks/use-select-file-handler"

interface ChatInputProps {}

export const ChatInput: FC<ChatInputProps> = () => {
  const { t } = useTranslation()

  const [isTyping, setIsTyping] = useState(false)
  // Only track a single loading state for all files
  const [isFilesLoading, setIsFilesLoading] = useState(false)

  const {
    isAssistantPickerOpen,
    focusAssistant,
    setFocusAssistant,
    userInput,
    chatMessages,
    isGenerating,
    selectedPreset,
    selectedAssistant,
    focusPrompt,
    setFocusPrompt,
    focusFile,
    focusTool,
    setFocusTool,
    isToolPickerOpen,
    isPromptPickerOpen,
    setIsPromptPickerOpen,
    isFilePickerOpen,
    setFocusFile,
    chatSettings,
    selectedTools,
    setSelectedTools,
    assistantImages
  } = useContext(ChatbotUIContext)

  const {
    chatInputRef,
    handleSendMessage,
    handleStopMessage,
    handleFocusChatInput
  } = useChatHandler()

  const { handleInputChange } = usePromptAndCommand()

  // Patch useSelectFileHandler to allow us to hook into file loading
  const { filesToAccept, handleSelectDeviceFiles } = useSelectFileHandler()

  const {
    setNewMessageContentToNextUserMessage,
    setNewMessageContentToPreviousUserMessage
  } = useChatHistoryHandler()

  const fileInputRef = useRef<HTMLInputElement>(null)

  // Focus input when preset or assistant changes
  useEffect(() => {
    const timer = setTimeout(() => {
      handleFocusChatInput()
    }, 200)
    return () => clearTimeout(timer)
  }, [selectedPreset, selectedAssistant, handleFocusChatInput])

  // Hotkey for focusing chat input
  useHotkey("l", handleFocusChatInput)

  // Improved: Remove duplicate navigation logic, clarify picker navigation
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (!isTyping && event.key === "Enter" && !event.shiftKey) {
        event.preventDefault()
        setIsPromptPickerOpen(false)
        handleSendMessage(userInput, chatMessages, false)
        return
      }

      // Picker navigation (Tab/Up/Down)
      if (
        isPromptPickerOpen ||
        isFilePickerOpen ||
        isToolPickerOpen ||
        isAssistantPickerOpen
      ) {
        if (
          event.key === "Tab" ||
          event.key === "ArrowUp" ||
          event.key === "ArrowDown"
        ) {
          event.preventDefault()
          if (isPromptPickerOpen) setFocusPrompt(f => !f)
          if (isFilePickerOpen) setFocusFile(f => !f)
          if (isToolPickerOpen) setFocusTool(f => !f)
          if (isAssistantPickerOpen) setFocusAssistant(f => !f)
          return
        }
      }

      // Chat history navigation (Ctrl+Shift+Up/Down)
      if (event.ctrlKey && event.shiftKey) {
        if (event.key === "ArrowUp") {
          event.preventDefault()
          setNewMessageContentToPreviousUserMessage()
          return
        }
        if (event.key === "ArrowDown") {
          event.preventDefault()
          setNewMessageContentToNextUserMessage()
          return
        }
      }
    },
    [
      isTyping,
      isPromptPickerOpen,
      isFilePickerOpen,
      isToolPickerOpen,
      isAssistantPickerOpen,
      setIsPromptPickerOpen,
      setFocusPrompt,
      setFocusFile,
      setFocusTool,
      setFocusAssistant,
      handleSendMessage,
      userInput,
      chatMessages,
      setNewMessageContentToPreviousUserMessage,
      setNewMessageContentToNextUserMessage
    ]
  )

  // Improved: Use useCallback, clarify logic, support multiple files
  const handlePaste = useCallback(
    (event: React.ClipboardEvent) => {
      const imagesAllowed = LLM_LIST.find(
        llm => llm.modelId === chatSettings?.model
      )?.imageInput

      const items = event.clipboardData.items
      const filesToUpload: File[] = []
      for (const item of items) {
        if (item.type.startsWith("image")) {
          if (!imagesAllowed) {
            toast.error(
              `Images are not supported for this model. Use models like GPT-4 Vision instead.`
            )
            return
          }
          const file = item.getAsFile()
          if (file) filesToUpload.push(file)
        } else if (item.kind === "file") {
          const file = item.getAsFile()
          if (file) filesToUpload.push(file)
        }
      }
      if (filesToUpload.length > 0) {
        handleFilesWithLoading(filesToUpload)
      }
    },
    [chatSettings?.model]
  )

  // Improved: Use useCallback, clarify logic
  const handleDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const files = event.dataTransfer.files
    if (files && files.length > 0) {
      handleFilesWithLoading(Array.from(files))
    }
  }, [])

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
  }

  // Helper to show a single loading indicator for all files
  const handleFilesWithLoading = useCallback(
    async (files: File[]) => {
      setIsFilesLoading(true)
      // Wait a tick to show loading UI before processing
      setTimeout(async () => {
        await handleSelectDeviceFiles(files)
        setIsFilesLoading(false)
      }, 100)
    },
    [handleSelectDeviceFiles]
  )

  // Improved: Extracted ToolChip and AssistantChip for clarity
  const ToolChip: FC<{
    tool: { id: string; name: string }
    onRemove: () => void
  }> = ({ tool, onRemove }) => (
    <div className="flex justify-center" onClick={onRemove}>
      <div className="flex cursor-pointer items-center justify-center space-x-1 rounded-lg bg-purple-600 px-3 py-1 hover:opacity-50">
        <IconBolt size={20} />
        <div>{tool.name}</div>
      </div>
    </div>
  )

  const AssistantChip: FC<{
    assistant: any
    image: string | undefined
  }> = ({ assistant, image }) => (
    <div className="border-primary mx-auto flex w-fit items-center space-x-2 rounded-lg border p-1.5">
      {assistant.image_path && image && (
        <Image
          className="rounded"
          src={image}
          width={28}
          height={28}
          alt={assistant.name}
        />
      )}
      <div className="text-sm font-bold">
        {t("Talking to")} {assistant.name}
      </div>
    </div>
  )

  // Single file loading chip for all files
  const FileLoadingChip: FC = () => (
    <div className="flex items-center space-x-2 rounded-lg border border-dashed border-gray-400 bg-gray-100 px-3 py-1">
      <IconLoader2 className="animate-spin text-gray-500" size={18} />
      <span className="text-sm text-gray-700">
        {t("Téléchargement de fichiers...")}
      </span>
      <span className="text-xs text-gray-400">Chargement...</span>
    </div>
  )

  return (
    <>
      <div className="flex flex-col flex-wrap justify-center gap-2">
        {/* Show a single loading chip while files are uploading */}
        {isFilesLoading ? (
          <div className="flex flex-col gap-1">
            <FileLoadingChip />
          </div>
        ) : (
          <ChatFilesDisplay />
        )}

        {selectedTools?.map(tool => (
          <ToolChip
            key={tool.id}
            tool={tool}
            onRemove={() =>
              setSelectedTools(selectedTools.filter(t => t.id !== tool.id))
            }
          />
        ))}

        {selectedAssistant && (
          <AssistantChip
            assistant={selectedAssistant}
            image={
              assistantImages.find(
                img => img.path === selectedAssistant.image_path
              )?.base64
            }
          />
        )}
      </div>

      <div
        className="border-input relative mt-3 flex min-h-[60px] w-full items-center justify-center rounded-xl border-2"
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        <div className="absolute bottom-[76px] left-0 max-h-[300px] w-full overflow-auto rounded-xl dark:border-none">
          <ChatCommandInput />
        </div>

        <IconCirclePlus
          className="absolute bottom-[12px] left-3 cursor-pointer p-1 hover:opacity-50"
          size={32}
          onClick={() => fileInputRef.current?.click()}
        />

        {/* Hidden input to select files from device */}
        <Input
          ref={fileInputRef}
          className="hidden"
          type="file"
          multiple
          onChange={e => {
            if (!e.target.files) return
            handleFilesWithLoading(Array.from(e.target.files))
          }}
          accept={filesToAccept}
        />

        <TextareaAutosize
          textareaRef={chatInputRef}
          className="ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring text-md flex w-full resize-none rounded-md border-none bg-transparent px-14 py-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          placeholder={t(
            // `Ask anything. Type "@" for assistants, "/" for prompts, "#" for files, and "!" for tools.`
            `Demandez n’importe quoi ...`
          )}
          onValueChange={handleInputChange}
          value={userInput}
          minRows={1}
          maxRows={18}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onCompositionStart={() => setIsTyping(true)}
          onCompositionEnd={() => setIsTyping(false)}
        />

        <div className="absolute bottom-[14px] right-3 cursor-pointer hover:opacity-50">
          {isGenerating ? (
            <IconPlayerStopFilled
              className="hover:bg-background animate-pulse rounded bg-transparent p-1"
              onClick={handleStopMessage}
              size={30}
            />
          ) : (
            <IconSend
              className={cn(
                "bg-primary text-secondary rounded p-1",
                !userInput && "cursor-not-allowed opacity-50"
              )}
              onClick={() => {
                if (!userInput) return
                handleSendMessage(userInput, chatMessages, false)
              }}
              size={30}
            />
          )}
        </div>
      </div>
    </>
  )
}
