// import { useContext, useEffect, useState, useCallback } from "react"
// import { ChatbotUIContext } from "@/context/context"
// import { createFile, createDocXFile, createPresentationFile } from "@/db/files" // Make sure these are correctly imported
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
//   "application/vnd.ms-powerpoint" // PPT (Older format, might need separate handling or conversion if extracted text is poor)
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

//   // Client-side PPTX text extraction
//   const extractTextFromPptx = useCallback(async (arrayBuffer: ArrayBuffer) => {
//     try {
//       const zip = await JSZip.loadAsync(arrayBuffer)
//       const slideFiles = Object.keys(zip.files).filter(
//         file =>
//           // Filter for slide XML files containing text content
//           file.startsWith("ppt/slides/slide") && file.endsWith(".xml")
//       )

//       const textPromises = slideFiles.map(async file => {
//         const slideContent = await zip.files[file].async("text")
//         // Use DOMParser to parse the XML and extract text
//         const parser = new DOMParser()
//         const xmlDoc = parser.parseFromString(slideContent, "application/xml")
//         const textElements = xmlDoc.getElementsByTagName("a:t") // Common tag for text in PPTX XML
//         let extractedText = ""

//         for (let i = 0; i < textElements.length; i++) {
//           extractedText += textElements[i].textContent + " "
//         }
//         return extractedText.trim()
//       })

//       const texts = await Promise.all(textPromises)
//       return texts.join("\n") // Join with newlines to preserve some slide separation
//     } catch (error) {
//       console.error(
//         "Error extracting text from presentation (client-side):",
//         error
//       )
//       throw new Error("Failed to extract text from presentation.")
//     }
//   }, [])

//   const extractTextFromPpt = useCallback(async (arrayBuffer: ArrayBuffer) => {
//     try {
//       console.log("Attempting to process .ppt file using external API...")

//       // Step 1: Send the .ppt file to the external API for processing
//       const response = await fetch("http://127.0.0.1:5000/extract-text", {
//         method: "POST",
//         body: arrayBuffer
//       })

//       if (!response.ok) {
//         throw new Error(`Failed to process .ppt file: ${response.statusText}`)
//       }

//       // Step 2: Retrieve the extracted text from the API response
//       const data = await response.json()
//       const extractedText = data.text

//       console.log("Text extraction from .ppt file complete.")
//       return extractedText
//     } catch (error) {
//       console.error(
//         "Error extracting text from .ppt file using external API:",
//         error
//       )
//       throw new Error(
//         `Failed to extract text from .ppt file: ${error instanceof Error ? error.message : String(error)}`
//       )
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
//         simplifiedFileType = "pptx" // Specifically for .pptx files
//       } else if (fileType.includes("application/vnd.ms-powerpoint")) {
//         simplifiedFileType = "ppt" // Specifically for .ppt files
//       }

//       // Check if the file type is explicitly supported
//       if (
//         !ACCEPTED_FILE_TYPES.split(",").includes(fileType) &&
//         !fileType.startsWith("image/")
//       ) {
//         console.warn("Unsupported file type:", fileType)
//         toast.error(
//           "Unsupported file type. Please upload a PDF, DOCX, PPTX, CSV, JSON, Markdown, or plain text file."
//         )
//         return
//       }

//       console.log("File type is supported:", simplifiedFileType)

//       // Add a loading placeholder to the message files display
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
//         // Perform client-side text extraction based on file type
//         if (fileType.includes("application/pdf")) {
//           console.log("Client-side: Extracting text from PDF.")
//           extractedText = await extractTextFromPDF(arrayBuffer)
//         } else if (
//           fileType.includes(
//             "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
//           )
//         ) {
//           console.log("Client-side: Extracting text from DOCX.")
//           const result = await mammoth.extractRawText({ arrayBuffer })
//           extractedText = result.value
//         } else if (
//           fileType.includes(
//             "application/vnd.openxmlformats-officedocument.presentationml.presentation"
//           )
//         ) {
//           console.log("Client-side: Extracting text from PPTX.")
//           extractedText = await extractTextFromPptx(arrayBuffer)
//         } else {
//           console.log(
//             "Client-side: Extracting text from plain text/other file."
//           )
//           extractedText = await file.text()
//         }

//         // Optional: Warn if no text was extracted (might indicate an empty/unreadable file)
//         if (!extractedText.trim() && simplifiedFileType !== "pptx") {
//           // PPTX client-side text isn't strictly essential for backend, but good for display
//           console.warn(
//             `Client-side: No readable text extracted from ${file.name}.`
//           )
//           // toast.info("No readable text could be extracted from the file for immediate display. Processing may continue on the server.");
//         } else {
//           console.log(
//             `Client-side: Text extracted. Length: ${extractedText.length}`
//           )
//         }

//         const fileRecord = {
//           user_id: profile.user_id,
//           description: "",
//           file_path: "", // This will be filled after upload
//           name: file.name,
//           size: file.size,
//           tokens: 0, // This will be filled after embeddings are generated
//           type: simplifiedFileType
//         }

//         let createdFile: CreatedFile
//         switch (simplifiedFileType) {
//           case "docx":
//             // For DOCX, client-extracted text is sent to the backend endpoint
//             createdFile = await createDocXFile(
//               extractedText,
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider
//             )
//             break
//           case "pptx":
//             // For PPTX, client-extracted text is sent to the backend endpoint
//             createdFile = await createPresentationFile(
//               extractedText,
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider
//             )
//             break
//           default:
//             // For other file types, the raw file is handled and processed by a generic route
//             createdFile = await createFile(
//               file,
//               fileRecord,
//               selectedWorkspace.id,
//               chatSettings.embeddingsProvider
//             )
//         }

//         console.log(
//           "File record created and processing initiated in database:",
//           createdFile
//         )

//         setFiles(prev => [...prev, createdFile as any]) // Add to the general files list

//         // Update the loading placeholder with the actual file ID
//         setNewMessageFiles(prev =>
//           prev.map(item =>
//             item.id === "loading"
//               ? {
//                   id: createdFile.id,
//                   name: createdFile.name,
//                   type: createdFile.type,
//                   file // Keep the original File object if further client-side ops are needed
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
//           `Failed to process the file: ${error instanceof Error ? error.message : String(error)}. Please check the console.`
//         )
//         // Remove the loading item if processing failed
//         setNewMessageFiles(prev => prev.filter(item => item.id !== "loading"))
//       }
//     },
//     [
//       profile,
//       selectedWorkspace,
//       chatSettings,
//       extractTextFromPDF,
//       extractTextFromPptx,
//       extractTextFromPpt,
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
