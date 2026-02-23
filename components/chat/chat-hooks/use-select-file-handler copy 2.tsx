// // selecte_file.tsx

// import { useContext, useEffect, useState, useCallback } from "react"
// import { ChatbotUIContext } from "@/context/context"
// import {
//   createFile,
//   createDocXFile,
//   // createPptxFile,
//   createPptFile
// } from "@/db/files" // Import new createPptFile
// import { LLM_LIST } from "@/lib/models/llm/llm-list"
// import { pdfjs } from "react-pdf"
// import mammoth from "mammoth"
// import JSZip from "jszip"
// import { toast } from "sonner"

// pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"

// export const ACCEPTED_FILE_TYPES = [
//   "text/csv",
//   "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // DOCX
//   "application/json",
//   "text/markdown",
//   "application/pdf",
//   "text/plain",
//   "application/vnd.openxmlformats-officedocument.presentationml.presentation", // PPTX
//   "application/vnd.ms-powerpoint" // PPT (Older format, handled server-side for text extraction)
// ].join(",")

// interface CreatedFile {
//   id: string
//   name: string
//   type: string
// }

// export const useSelectFileHandler = () => {
//   const {
//     selectedWorkspace,
//     profile,
//     chatSettings,
//     setNewMessageFiles,
//     setShowFilesDisplay,
//     setFiles,
//     setUseRetrieval
//   } = useContext(ChatbotUIContext)

//   const [filesToAccept, setFilesToAccept] = useState(ACCEPTED_FILE_TYPES)

//   useEffect(() => {
//     const updateAcceptedFileTypes = () => {
//       const model = chatSettings?.model
//       const FULL_MODEL = LLM_LIST.find(llm => llm.modelId === model)

//       if (FULL_MODEL) {
//         setFilesToAccept(
//           FULL_MODEL.imageInput
//             ? `${ACCEPTED_FILE_TYPES},image/*`
//             : ACCEPTED_FILE_TYPES
//         )
//       }
//     }

//     updateAcceptedFileTypes()
//   }, [chatSettings?.model])

//   const extractTextFromPDF = useCallback(async (arrayBuffer: ArrayBuffer) => {
//     try {
//       const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise
//       const textPromises = Array.from(
//         { length: pdf.numPages },
//         async (_, i) => {
//           const page = await pdf.getPage(i + 1)
//           const content = await page.getTextContent()
//           return content.items
//             .map(item => ("str" in item ? item.str : ""))
//             .join(" ")
//         }
//       )
//       const texts = await Promise.all(textPromises)
//       return texts.join(" ")
//     } catch (error) {
//       console.error("Error extracting text from PDF (client-side):", error)
//       throw new Error("Failed to extract text from PDF.")
//     }
//   }, [])

//   // Client-side PPTX text extraction (for .pptx files)
//   const extractTextFromPptx = useCallback(async (arrayBuffer: ArrayBuffer) => {
//     // Renamed from extractTextFromPresentation
//     try {
//       const zip = await JSZip.loadAsync(arrayBuffer)
//       const slideFiles = Object.keys(zip.files).filter(
//         file => file.startsWith("ppt/slides/slide") && file.endsWith(".xml")
//       )

//       const textPromises = slideFiles.map(async file => {
//         const slideContent = await zip.files[file].async("text")
//         const parser = new DOMParser()
//         const xmlDoc = parser.parseFromString(slideContent, "application/xml")
//         const textElements = xmlDoc.getElementsByTagName("a:t")
//         let extractedText = ""

//         for (let i = 0; i < textElements.length; i++) {
//           extractedText += textElements[i].textContent + " "
//         }
//         return extractedText.trim()
//       })

//       const texts = await Promise.all(textPromises)
//       return texts.join("\n")
//     } catch (error) {
//       console.error("Error extracting text from PPTX (client-side):", error)
//       throw new Error("Failed to extract text from PPTX.")
//     }
//   }, [])

//   const handleSelectDeviceFile = useCallback(
//     async (file: File) => {
//       console.log("Starting file selection process")

//       if (!profile || !selectedWorkspace || !chatSettings) {
//         console.warn("Missing profile, selectedWorkspace, or chatSettings.")
//         toast.error(
//           "Please ensure you are logged in, have a workspace selected, and chat settings are configured."
//         )
//         return
//       }

//       setShowFilesDisplay(true)
//       setUseRetrieval(true)

//       if (!file) {
//         console.warn("No file selected.")
//         return
//       }

//       console.log("File selected:", file.name)

//       const fileType = file.type
//       let simplifiedFileType = fileType.split("/")[1]

//       if (fileType.includes("pdf")) simplifiedFileType = "pdf"
//       else if (fileType.includes("wordprocessingml.document"))
//         simplifiedFileType = "docx"
//       else if (fileType.includes("presentationml.presentation")) {
//         simplifiedFileType = "pptx"
//       } else if (fileType.includes("application/vnd.ms-powerpoint")) {
//         simplifiedFileType = "ppt"
//       }

//       if (
//         !ACCEPTED_FILE_TYPES.split(",").includes(fileType) &&
//         !fileType.startsWith("image/")
//       ) {
//         console.warn("Unsupported file type:", fileType)
//         toast.error(
//           "Unsupported file type. Please upload a PDF, DOCX, PPTX, PPT, CSV, JSON, Markdown, or plain text file."
//         )
//         return
//       }

//       console.log("File type recognized as:", simplifiedFileType)

//       setNewMessageFiles(prev => [
//         ...prev,
//         {
//           id: "loading",
//           name: file.name,
//           type: simplifiedFileType,
//           file
//         }
//       ])

//       try {
//         const arrayBuffer = await file.arrayBuffer()
//         console.log("Array buffer obtained from file.")

//         let extractedText = ""
//         let createdFile: CreatedFile

//         const fileRecord = {
//           user_id: profile.user_id,
//           description: "",
//           file_path: "",
//           name: file.name,
//           size: file.size,
//           tokens: 0,
//           type: simplifiedFileType
//         }

//         switch (simplifiedFileType) {
//           case "pdf":
//             console.log("Client-side: Extracting text from PDF.")
//             extractedText = await extractTextFromPDF(arrayBuffer)
//             createdFile = await createFile(
//               extractedText,
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider,
//               simplifiedFileType
//             )
//             break
//           case "docx":
//             console.log("Client-side: Extracting text from DOCX.")
//             const result = await mammoth.extractRawText({ arrayBuffer })
//             extractedText = result.value
//             createdFile = await createDocXFile(
//               extractedText,
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider
//             )
//             break
//           case "pptx":
//             console.log("Client-side: Extracting text from PPTX.")
//             extractedText = await extractTextFromPptx(arrayBuffer) // Use extractTextFromPptx
//             createdFile = await createPptxFile(
//               extractedText,
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider
//             ) // Call createPptxFile
//             break
//           case "ppt":
//             console.log(
//               "Client-side: Skipping text extraction for PPT. Server will handle binary."
//             )
//             // No extractedText sent for .ppt
//             createdFile = await createPptFile(
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider
//             ) // Call new createPptFile
//             break
//           case "plain": // Assuming default for text/*, csv, json, md
//           case "csv":
//           case "json":
//           case "markdown":
//             console.log(
//               `Client-side: Extracting text from ${simplifiedFileType} file.`
//             )
//             extractedText = await file.text()
//             createdFile = await createFile(
//               extractedText,
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider,
//               simplifiedFileType
//             )
//             break
//           default:
//             throw new Error("Unsupported file type after initial check.")
//         }

//         if (
//           !extractedText.trim() &&
//           (simplifiedFileType === "pdf" ||
//             simplifiedFileType === "docx" ||
//             simplifiedFileType === "pptx" ||
//             simplifiedFileType === "plain" ||
//             simplifiedFileType === "csv" ||
//             simplifiedFileType === "json" ||
//             simplifiedFileType === "markdown")
//         ) {
//           console.warn(
//             `Client-side: No readable text extracted from ${file.name}. This might be an empty or unreadable file.`
//           )
//         } else if (extractedText.trim()) {
//           console.log(
//             `Client-side: Text extracted. Length: ${extractedText.length}`
//           )
//         }

//         console.log(
//           "File record created and processing initiated:",
//           createdFile
//         )

//         setFiles(prev => [...prev, createdFile as any])

//         setNewMessageFiles(prev =>
//           prev.map(item =>
//             item.id === "loading"
//               ? {
//                   id: createdFile.id,
//                   name: createdFile.name,
//                   type: createdFile.type,
//                   file
//                 }
//               : item
//           )
//         )
//       } catch (error) {
//         console.error(
//           "Error encountered during file selection and processing:",
//           error
//         )
//         toast.error(
//           `Failed to process the file: ${error instanceof Error ? error.message : String(error)}. Please check the console for details.`
//         )
//         setNewMessageFiles(prev => prev.filter(item => item.id !== "loading"))
//       }
//     },
//     [
//       profile,
//       selectedWorkspace,
//       chatSettings,
//       extractTextFromPDF,
//       extractTextFromPptx,
//       setFiles,
//       setNewMessageFiles,
//       setShowFilesDisplay,
//       setUseRetrieval
//     ]
//   )

//   return {
//     handleSelectDeviceFile,
//     filesToAccept
//   }
// }
