// components/chat/chat-hooks/use-select-file-handler.tsx

import { useContext, useEffect, useState, useCallback } from "react"
import { ChatbotUIContext } from "@/context/context"
import {
  createFile,
  createDocXFile,
  createPresentationFile,
  createExcelFile
} from "@/db/files"
import { LLM_LIST } from "@/lib/models/llm/llm-list"
import { pdfjs } from "react-pdf"
import mammoth from "mammoth"
import JSZip from "jszip"
import { toast } from "sonner"
import * as XLSX from "xlsx"
import { v4 as uuidv4 } from "uuid"

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"

export const ACCEPTED_FILE_TYPES = [
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // DOCX
  "application/msword", // DOC
  "application/json",
  "text/markdown",
  "application/pdf",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation", // PPTX
  "application/vnd.ms-powerpoint", // PPT
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // XLSX
  "application/vnd.ms-excel" // XLS
].join(",")

interface CreatedFile {
  id: string
  name: string
  type: string
}

const getSimplifiedFileType = (fileType: string): string => {
  if (fileType.includes("pdf")) return "pdf"
  if (fileType.includes("wordprocessingml.document")) return "docx"
  if (fileType.includes("msword")) return "doc"
  if (fileType.includes("presentationml.presentation")) return "pptx"
  if (fileType.includes("application/vnd.ms-powerpoint")) return "ppt"
  if (fileType.includes("spreadsheetml.sheet")) return "xlsx"
  if (fileType.includes("ms-excel")) return "xls"
  if (fileType.includes("csv")) return "csv"
  if (fileType.includes("json")) return "json"
  if (fileType.includes("markdown")) return "md"
  if (fileType.includes("plain")) return "txt"
  if (fileType.startsWith("image/")) return "image"
  return fileType.split("/")[1] || fileType
}

const isAcceptedFileType = (fileType: string) =>
  ACCEPTED_FILE_TYPES.split(",").includes(fileType) ||
  fileType.startsWith("image/")

export const useSelectFileHandler = () => {
  const {
    selectedWorkspace,
    profile,
    chatSettings,
    setNewMessageFiles,
    setShowFilesDisplay,
    setFiles,
    setUseRetrieval
  } = useContext(ChatbotUIContext)

  const [filesToAccept, setFilesToAccept] = useState(ACCEPTED_FILE_TYPES)

  useEffect(() => {
    const model = chatSettings?.model
    const fullModel = LLM_LIST.find(llm => llm.modelId === model)
    setFilesToAccept(
      fullModel?.imageInput
        ? `${ACCEPTED_FILE_TYPES},image/*`
        : ACCEPTED_FILE_TYPES
    )
  }, [chatSettings?.model])

  // PDF text extraction
  const extractTextFromPDF = useCallback(async (arrayBuffer: ArrayBuffer) => {
    try {
      const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise
      const texts = await Promise.all(
        Array.from({ length: pdf.numPages }, async (_, i) => {
          const page = await pdf.getPage(i + 1)
          const content = await page.getTextContent()
          return content.items
            .map(item => ("str" in item ? item.str : ""))
            .join(" ")
        })
      )
      return texts.join(" ")
    } catch (error) {
      console.error("Error extracting text from PDF:", error)
      throw new Error("Failed to extract text from PDF.")
    }
  }, [])

  // PPTX text extraction
  const extractTextFromPptx = useCallback(async (arrayBuffer: ArrayBuffer) => {
    try {
      const zip = await JSZip.loadAsync(arrayBuffer)
      const slideFiles = Object.keys(zip.files).filter(
        file => file.startsWith("ppt/slides/slide") && file.endsWith(".xml")
      )
      const texts = await Promise.all(
        slideFiles.map(async file => {
          const slideContent = await zip.files[file].async("text")
          const parser = new DOMParser()
          const xmlDoc = parser.parseFromString(slideContent, "application/xml")
          const textElements = xmlDoc.getElementsByTagName("a:t")
          return Array.from(textElements)
            .map(el => el.textContent || "")
            .join(" ")
            .trim()
        })
      )
      return texts.join("\n")
    } catch (error) {
      console.error("Error extracting text from PPTX:", error)
      throw new Error("Failed to extract text from presentation.")
    }
  }, [])

  // PPT (legacy) text extraction via external API
  const extractTextFromPpt = useCallback(async (arrayBuffer: ArrayBuffer) => {
    try {
      const response = await fetch("http://127.0.0.1:5000/extract-text", {
        method: "POST",
        body: arrayBuffer
      })
      if (!response.ok) {
        throw new Error(`Failed to process .ppt file: ${response.statusText}`)
      }
      const data = await response.json()
      return data.text
    } catch (error) {
      console.error("Error extracting text from .ppt file:", error)
      throw new Error(
        `Failed to extract text from .ppt file: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }, [])

  // Excel text extraction
  const extractTextFromExcel = useCallback(async (arrayBuffer: ArrayBuffer) => {
    try {
      const data = new Uint8Array(arrayBuffer)
      const workbook = XLSX.read(data, { type: "array" })
      let extractedText = ""
      workbook.SheetNames.forEach(sheetName => {
        const worksheet = workbook.Sheets[sheetName]
        extractedText += XLSX.utils.sheet_to_csv(worksheet) + "\n"
      })
      return extractedText.trim()
    } catch (error) {
      console.error("Error extracting text from Excel file:", error)
      throw new Error("Failed to extract text from Excel file.")
    }
  }, [])

  // Main file processing logic
  const processSingleFile = useCallback(
    async (file: File, tempId: string) => {
      if (!profile || !selectedWorkspace || !chatSettings) {
        toast.error(
          "Please ensure you are logged in, have a workspace selected, and chat settings are configured."
        )
        return
      }
      if (!file) return

      const fileType = file.type
      const simplifiedFileType = getSimplifiedFileType(fileType)

      if (!isAcceptedFileType(fileType)) {
        toast.error(
          "Unsupported file type. Please upload a PDF, DOCX, DOC, PPTX, PPT, XLSX, XLS, CSV, JSON, Markdown, or plain text file."
        )
        return
      }

      setNewMessageFiles(prev => [
        ...prev,
        {
          id: tempId,
          name: file.name,
          type: simplifiedFileType,
          file
        }
      ])

      try {
        const arrayBuffer = await file.arrayBuffer()
        let extractedText = ""

        if (fileType.includes("application/pdf")) {
          extractedText = await extractTextFromPDF(arrayBuffer)
        } else if (
          fileType.includes(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          ) ||
          fileType.includes("application/msword")
        ) {
          const result = await mammoth.extractRawText({ arrayBuffer })
          extractedText = result.value
        } else if (
          fileType.includes(
            "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          )
        ) {
          extractedText = await extractTextFromPptx(arrayBuffer)
        } else if (
          fileType.includes(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          ) ||
          fileType.includes("application/vnd.ms-excel")
        ) {
          extractedText = await extractTextFromExcel(arrayBuffer)
        } else if (fileType.includes("application/vnd.ms-powerpoint")) {
          extractedText = await extractTextFromPpt(arrayBuffer)
        } else {
          extractedText = await file.text()
        }

        if (!extractedText.trim() && simplifiedFileType !== "pptx") {
          // PPTX client-side text isn't strictly essential for backend, but good for display
          console.warn(`No readable text extracted from ${file.name}.`)
        }

        const fileRecord = {
          user_id: profile.user_id,
          description: "",
          file_path: "",
          name: file.name,
          size: file.size,
          tokens: 0,
          type: simplifiedFileType
        }

        let createdFile: CreatedFile
        switch (simplifiedFileType) {
          case "docx":
          case "doc":
            createdFile = await createDocXFile(
              extractedText,
              file,
              fileRecord,
              selectedWorkspace.id,
              chatSettings.embeddingsProvider
            )
            break
          case "pptx":
            createdFile = await createPresentationFile(
              extractedText,
              file,
              fileRecord,
              selectedWorkspace.id,
              chatSettings.embeddingsProvider
            )
            break
          case "xlsx":
          case "xls":
            createdFile = await createExcelFile(
              extractedText,
              file,
              fileRecord,
              selectedWorkspace.id,
              chatSettings.embeddingsProvider
            )
            break
          default:
            createdFile = await createFile(
              file,
              fileRecord,
              selectedWorkspace.id,
              chatSettings.embeddingsProvider
            )
        }

        setFiles(prev => [...prev, createdFile as any])
        setNewMessageFiles(prev =>
          prev.map(item =>
            item.id === tempId
              ? {
                  id: createdFile.id,
                  name: createdFile.name,
                  type: createdFile.type,
                  file
                }
              : item
          )
        )
      } catch (error) {
        toast.error(
          `Failed to process the file: ${error instanceof Error ? error.message : String(error)}. Please check the console.`
        )
        setNewMessageFiles(prev => prev.filter(item => item.id !== tempId))
      }
    },
    [
      profile,
      selectedWorkspace,
      chatSettings,
      extractTextFromPDF,
      extractTextFromPptx,
      extractTextFromPpt,
      extractTextFromExcel,
      setFiles,
      setNewMessageFiles
    ]
  )

  // Single file handler
  const handleSelectDeviceFile = useCallback(
    async (file: File) => {
      if (!file) return
      setShowFilesDisplay(true)
      setUseRetrieval(true)
      const tempId = `loading-${uuidv4()}`
      await processSingleFile(file, tempId)
    },
    [processSingleFile, setShowFilesDisplay, setUseRetrieval]
  )

  // Multiple files handler
  const handleSelectDeviceFiles = useCallback(
    async (files: File[]) => {
      if (!files?.length) return
      setShowFilesDisplay(true)
      setUseRetrieval(true)
      for (const file of files) {
        const tempId = `loading-${uuidv4()}`
        // eslint-disable-next-line no-await-in-loop
        await processSingleFile(file, tempId)
      }
    },
    [processSingleFile, setShowFilesDisplay, setUseRetrieval]
  )

  return {
    handleSelectDeviceFile,
    handleSelectDeviceFiles,
    filesToAccept
  }
}
