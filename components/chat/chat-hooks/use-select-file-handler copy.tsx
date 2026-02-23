import { useContext, useEffect, useState } from "react"
import { ChatbotUIContext } from "@/context/context"
import { createDocXFile, createFile, createPresentationFile } from "@/db/files"
import { LLM_LIST } from "@/lib/models/llm/llm-list"
import { pdfjs } from "react-pdf"
import mammoth from "mammoth"
import JSZip from "jszip"
import { parseStringPromise } from "xml2js"
import { toast } from "sonner"

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"

export const ACCEPTED_FILE_TYPES = [
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/json",
  "text/markdown",
  "application/pdf",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation", // PPTX
  "application/vnd.ms-powerpoint" // PPT
].join(",")

// Define the type for createdFile
interface CreatedFile {
  id: string
  name: string
  type: string
  // Add other properties as needed
}

export const useSelectFileHandler = () => {
  const {
    selectedWorkspace,
    profile,
    chatSettings,
    setNewMessageImages,
    setNewMessageFiles,
    setShowFilesDisplay,
    setFiles,
    setUseRetrieval
  } = useContext(ChatbotUIContext)

  const [filesToAccept, setFilesToAccept] = useState(ACCEPTED_FILE_TYPES)

  useEffect(() => {
    updateAcceptedFileTypes()
  }, [chatSettings?.model])

  const updateAcceptedFileTypes = () => {
    const model = chatSettings?.model
    const FULL_MODEL = LLM_LIST.find(llm => llm.modelId === model)

    if (!FULL_MODEL) return

    setFilesToAccept(
      FULL_MODEL.imageInput
        ? `${ACCEPTED_FILE_TYPES},image/*`
        : ACCEPTED_FILE_TYPES
    )
  }

  const extractTextFromPDF = async (arrayBuffer: ArrayBuffer) => {
    const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise
    let text = ""

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      text += content.items
        .map(item => ("str" in item ? item.str : ""))
        .join(" ")
    }

    return text
  }

  // const handleSelectDeviceFile = async (file: File) => {
  //   console.log("Starting file selection process");

  //   if (!profile || !selectedWorkspace || !chatSettings) {
  //     console.log("Missing profile, selectedWorkspace, or chatSettings");
  //     return;
  //   }

  //   setShowFilesDisplay(true);
  //   setUseRetrieval(true);

  //   if (!file) {
  //     console.log("No file selected");
  //     return;
  //   }

  //   console.log("File selected:", file.name);

  //   const fileType = file.type;
  //   let simplifiedFileType = fileType.split("/")[1];

  //   if (fileType.includes("pdf")) simplifiedFileType = "pdf";
  //   if (fileType.includes("wordprocessingml.document")) simplifiedFileType = "docx";
  //   if (fileType.includes("presentationml.presentation") || fileType.includes("application/vnd.ms-powerpoint")) {
  //     simplifiedFileType = "pptx";
  //   }

  //   if (!ACCEPTED_FILE_TYPES.includes(fileType)) {
  //     console.log("Unsupported file type:", fileType);
  //     toast.error("Unsupported file type.");
  //     return;
  //   }

  //   console.log("File type is supported:", simplifiedFileType);

  //   setNewMessageFiles(prev => [
  //     ...prev,
  //     {
  //       id: "loading",
  //       name: file.name,
  //       type: simplifiedFileType,
  //       file
  //     }
  //   ]);

  //   try {
  //     const arrayBuffer = await file.arrayBuffer();
  //     console.log("Array buffer obtained");

  //     let extractedText = "";

  //     if (fileType.includes("application/pdf")) {
  //       console.log("Extracting text from PDF");
  //       extractedText = await extractTextFromPDF(arrayBuffer);
  //     } else if (fileType.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document")) {
  //       console.log("Extracting text from DOCX");
  //       const result = await mammoth.extractRawText({ arrayBuffer });
  //       extractedText = result.value;
  //     } else if (fileType.includes("application/vnd.openxmlformats-officedocument.presentationml.presentation")) {
  //       console.log("Extracting text from PPTX");
  //       extractedText = await extractTextFromPresentation(arrayBuffer);
  //     } else {
  //       console.log("Extracting text from plain text file");
  //       const textContent = await file.text();
  //       extractedText = textContent;
  //     }

  //     if (!extractedText.trim()) {
  //       console.log("Failed to extract text from the file");
  //       toast.error("Failed to extract text from the file.");
  //       return;
  //     }

  //     console.log("Text extracted successfully");

  //     const createdFile =
  //       simplifiedFileType === "docx"
  //         ? await createDocXFile(
  //             extractedText,
  //             file,
  //             {
  //               user_id: profile.user_id,
  //               description: "",
  //               file_path: "",
  //               name: file.name,
  //               size: file.size,
  //               tokens: 0,
  //               type: simplifiedFileType
  //             },
  //             selectedWorkspace.id,
  //             chatSettings.embeddingsProvider
  //           )
  //         : simplifiedFileType === "pptx"
  //           ? await createPresentationFile(
  //               file,
  //               {
  //                 user_id: profile.user_id,
  //                 description: "",
  //                 file_path: "",
  //                 name: file.name,
  //                 size: file.size,
  //                 tokens: 0,
  //                 type: simplifiedFileType
  //               },
  //               selectedWorkspace.id,
  //               chatSettings.embeddingsProvider,
  //               simplifiedFileType
  //             )
  //           : await createFile(
  //               file,
  //               {
  //                 user_id: profile.user_id,
  //                 description: "",
  //                 file_path: "",
  //                 name: file.name,
  //                 size: file.size,
  //                 tokens: 0,
  //                 type: simplifiedFileType
  //               },
  //               selectedWorkspace.id,
  //               chatSettings.embeddingsProvider
  //             );

  //     console.log("File created successfully:", createdFile);

  //     setFiles(prev => [...prev, createdFile]);

  //     setNewMessageFiles(prev =>
  //       prev.map(item =>
  //         item.id === "loading"
  //           ? {
  //               id: createdFile.id,
  //               name: createdFile.name,
  //               type: createdFile.type,
  //               file
  //             }
  //           : item
  //       )
  //     );
  //   } catch (error) {
  //     console.error("Error processing file:", error);
  //     toast.error("Failed to process the file. Please check the console for more details.");
  //   }
  // };
  const extractTextFromPresentation = async (arrayBuffer: ArrayBuffer) => {
    const zip = await JSZip.loadAsync(arrayBuffer)
    let text = ""

    const slideFiles = Object.keys(zip.files).filter(file =>
      file.startsWith("ppt/slides/slide")
    )

    for (const file of slideFiles) {
      const slideContent = await zip.files[file].async("text")
      const parsedXml = await parseStringPromise(slideContent)

      const textElements =
        parsedXml["p:sld"]["p:cSld"][0]["p:spTree"][0]["p:sp"]
      if (Array.isArray(textElements)) {
        textElements.forEach(sp => {
          if (sp["p:txBody"]) {
            sp["p:txBody"].forEach((txBody: { [x: string]: any[] }) => {
              if (txBody["a:p"]) {
                txBody["a:p"].forEach(p => {
                  if (p["a:r"]) {
                    p["a:r"].forEach((r: { [x: string]: any[] }) => {
                      if (r["a:t"]) {
                        text += r["a:t"].join(" ") + "\n"
                      }
                    })
                  }
                })
              }
            })
          }
        })
      }
    }

    return text
  }

  const handleSelectDeviceFile = async (file: File) => {
    console.log("Starting file selection process")

    if (!profile || !selectedWorkspace || !chatSettings) {
      console.log("Missing profile, selectedWorkspace, or chatSettings")
      return
    }

    setShowFilesDisplay(true)
    setUseRetrieval(true)

    if (!file) {
      console.log("No file selected")
      return
    }

    console.log("File selected:", file.name)

    const fileType = file.type
    let simplifiedFileType = fileType.split("/")[1]

    if (fileType.includes("pdf")) simplifiedFileType = "pdf"
    if (fileType.includes("wordprocessingml.document"))
      simplifiedFileType = "docx"
    if (
      fileType.includes("presentationml.presentation") ||
      fileType.includes("application/vnd.ms-powerpoint")
    ) {
      simplifiedFileType = "pptx"
    }

    if (!ACCEPTED_FILE_TYPES.includes(fileType)) {
      console.log("Unsupported file type:", fileType)
      toast.error("Unsupported file type.")
      return
    }

    console.log("File type is supported:", simplifiedFileType)

    setNewMessageFiles(prev => [
      ...prev,
      {
        id: "loading",
        name: file.name,
        type: simplifiedFileType,
        file
      }
    ])

    try {
      const arrayBuffer = await file.arrayBuffer()
      console.log("Array buffer obtained", arrayBuffer)

      let extractedText = ""

      if (fileType.includes("application/pdf")) {
        console.log("Extracting text from PDF")
        extractedText = await extractTextFromPDF(arrayBuffer)
      } else if (
        fileType.includes(
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
      ) {
        console.log("Extracting text from DOCX")
        const result = await mammoth.extractRawText({ arrayBuffer })
        extractedText = result.value
      } else if (
        fileType.includes(
          "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        )
      ) {
        console.log("Extracting text from PPTX")
        extractedText = await extractTextFromPresentation(arrayBuffer)
      } else {
        console.log("Extracting text from plain text file")
        const textContent = await file.text()
        extractedText = textContent
      }

      if (!extractedText.trim()) {
        console.log("Failed to extract text from the file")
        toast.error("Failed to extract text from the file.")
        return
      }

      console.log("Text extracted successfully")
      console.log("Extracted text:", extractedText)

      const createdFile =
        simplifiedFileType === "docx"
          ? await createDocXFile(
              extractedText,
              file,
              {
                user_id: profile.user_id,
                description: "",
                file_path: "",
                name: file.name,
                size: file.size,
                tokens: 0,
                type: simplifiedFileType
              },
              selectedWorkspace.id,
              chatSettings.embeddingsProvider
            )
          : simplifiedFileType === "pptx"
            ? await createPresentationFile(
                extractedText,
                file,
                {
                  user_id: profile.user_id,
                  description: "",
                  file_path: "",
                  name: file.name,
                  size: file.size,
                  tokens: 0,
                  type: simplifiedFileType
                },
                selectedWorkspace.id,
                chatSettings.embeddingsProvider
              )
            : await createFile(
                file,
                {
                  user_id: profile.user_id,
                  description: "",
                  file_path: "",
                  name: file.name,
                  size: file.size,
                  tokens: 0,
                  type: simplifiedFileType
                },
                selectedWorkspace.id,
                chatSettings.embeddingsProvider
              )

      console.log("File created successfully:", createdFile)

      setFiles(prev => [...prev, createdFile])

      setNewMessageFiles(prev =>
        prev.map(item =>
          item.id === "loading"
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
      console.error("Error processing file:", error)
      toast.error(
        "Failed to process the file. Please check the console for more details."
      )
    }
  }

  return {
    handleSelectDeviceFile,
    filesToAccept
  }
}
