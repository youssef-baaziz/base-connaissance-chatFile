import { supabase } from "@/lib/supabase/browser-client"
import { TablesInsert, TablesUpdate } from "@/supabase/types"
import mammoth from "mammoth"
import { toast } from "sonner"
import { uploadFile } from "./storage/files"
import * as XLSX from "xlsx" // Assurez-vous que la bibliothèque XLSX est bien installée

export const getFileById = async (fileId: string) => {
  const { data: file, error } = await supabase
    .from("files")
    .select("*")
    .eq("id", fileId)
    .single()

  if (error || !file) {
    throw new Error(error?.message || "File not found")
  }

  return file
}

export const getFileWorkspacesByWorkspaceId = async (workspaceId: string) => {
  const { data: workspace, error } = await supabase
    .from("workspaces")
    .select(
      `
      id,
      name,
      files (*)
    `
    )
    .eq("id", workspaceId)
    .single()

  if (error || !workspace) {
    throw new Error(error?.message || "Workspace not found")
  }

  return workspace
}

export const getFileWorkspacesByFileId = async (fileId: string) => {
  const { data: file, error } = await supabase
    .from("files")
    .select(
      `
      id,
      name,
      workspaces (*)
    `
    )
    .eq("id", fileId)
    .single()

  if (error || !file) {
    throw new Error(error?.message || "File not found")
  }

  return file
}

export const createFileBasedOnExtension = async (
  file: File,
  fileRecord: TablesInsert<"files">,
  workspace_id: string,
  embeddingsProvider: "openai" | "local"
) => {
  const fileExtension = file.name.split(".").pop()?.toLowerCase()

  if (fileExtension === "docx") {
    const arrayBuffer = await file.arrayBuffer()
    const result = await mammoth.extractRawText({
      arrayBuffer
    })

    return createDocXFile(
      result.value,
      file,
      fileRecord,
      workspace_id,
      embeddingsProvider
    )
  } else if (fileExtension === "pptx") {
    const arrayBuffer = await file.arrayBuffer()
    const result = await mammoth.extractRawText({
      arrayBuffer
    })
    return createPresentationFile(
      result.value,
      file,
      fileRecord,
      workspace_id,
      embeddingsProvider
    )
  } else if (fileExtension === "xlsx" || fileExtension === "xls") {
    const arrayBuffer = await file.arrayBuffer()
    const workbook = XLSX.read(arrayBuffer, { type: "array" })
    const sheetName = workbook.SheetNames[0]
    const worksheet = workbook.Sheets[sheetName]
    const text = XLSX.utils.sheet_to_csv(worksheet) // Convertir la feuille en CSV pour l'extraction de texte

    return createExcelFile(
      text, // Passer le texte extrait
      file,
      fileRecord,
      workspace_id,
      embeddingsProvider
    )
  } else {
    return createFile(file, fileRecord, workspace_id, embeddingsProvider)
  }
}

// For non-docx, non-pptx, non-xlsx, non-xls files
export const createFile = async (
  file: File,
  fileRecord: TablesInsert<"files">,
  workspace_id: string,
  embeddingsProvider: "openai" | "local"
) => {
  let validFilename = fileRecord.name.replace(/[^a-z0-9.]/gi, "_").toLowerCase()
  const extension = file.name.split(".").pop()
  const extensionIndex = validFilename.lastIndexOf(".")
  const baseName = validFilename.substring(
    0,
    extensionIndex < 0 ? undefined : extensionIndex
  )
  const maxBaseNameLength = 100 - (extension?.length || 0) - 1
  fileRecord.name =
    baseName.length > maxBaseNameLength
      ? baseName.substring(0, maxBaseNameLength) + "." + extension
      : baseName + "." + extension

  const { data: createdFile, error } = await supabase
    .from("files")
    .insert([fileRecord])
    .select("*")
    .single()

  if (error) {
    throw new Error(error.message)
  }

  await createFileWorkspace({
    user_id: createdFile.user_id,
    file_id: createdFile.id,
    workspace_id
  })

  const filePath = await uploadFile(file, {
    name: createdFile.name,
    user_id: createdFile.user_id,
    file_id: createdFile.name
  })

  await updateFile(createdFile.id, {
    file_path: filePath
  })

  const formData = new FormData()
  formData.append("file_id", createdFile.id)
  formData.append("embeddingsProvider", embeddingsProvider)

  const response = await fetch("/api/retrieval/process", {
    method: "POST",
    body: formData
  })

  if (!response.ok) {
    const jsonText = await response.text()
    const json = JSON.parse(jsonText)
    console.error(
      `Error processing file:${createdFile.id}, status:${response.status}, response:${json.message}`
    )
    toast.error("Failed to process file. Reason:" + json.message, {
      duration: 10000
    })
    await deleteFile(createdFile.id)
  }

  const fetchedFile = await getFileById(createdFile.id)

  return fetchedFile
}

// Handle docx files
export const createDocXFile = async (
  text: string,
  file: File,
  fileRecord: TablesInsert<"files">,
  workspace_id: string,
  embeddingsProvider: "openai" | "local"
) => {
  const { data: createdFile, error } = await supabase
    .from("files")
    .insert([fileRecord])
    .select("*")
    .single()

  if (error) {
    throw new Error(error.message)
  }

  await createFileWorkspace({
    user_id: createdFile.user_id,
    file_id: createdFile.id,
    workspace_id
  })

  const filePath = await uploadFile(file, {
    name: createdFile.name,
    user_id: createdFile.user_id,
    file_id: createdFile.name
  })

  await updateFile(createdFile.id, {
    file_path: filePath
  })

  const response = await fetch("/api/retrieval/process/docx", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      text: text,
      fileId: createdFile.id,
      embeddingsProvider,
      fileExtension: "docx"
    })
  })

  if (!response.ok) {
    const jsonText = await response.text()
    const json = JSON.parse(jsonText)
    console.error(
      `Error processing file:${createdFile.id}, status:${response.status}, response:${json.message}`
    )
    toast.error("Failed to process file. Reason:" + json.message, {
      duration: 10000
    })
    await deleteFile(createdFile.id)
  }

  const fetchedFile = await getFileById(createdFile.id)

  return fetchedFile
}

// Handle pptx and ppt files
export const createPresentationFile = async (
  text: string, // This text will now be sent to the backend
  file: File,
  fileRecord: TablesInsert<"files">,
  workspace_id: string,
  embeddingsProvider: "openai" | "local"
) => {
  try {
    // Ensure the filename is safe and correctly formatted, similar to createFile
    let validFilename = fileRecord.name
      .replace(/[^a-z0-9.]/gi, "_")
      .toLowerCase()
    const extension = file.name.split(".").pop()
    const extensionIndex = validFilename.lastIndexOf(".")
    const baseName = validFilename.substring(
      0,
      extensionIndex < 0 ? undefined : extensionIndex
    )
    const maxBaseNameLength = 100 - (extension?.length || 0) - 1
    fileRecord.name =
      baseName.length > maxBaseNameLength
        ? baseName.substring(0, maxBaseNameLength) + "." + extension
        : baseName + "." + extension

    const { data: createdFile, error } = await supabase
      .from("files")
      .insert([fileRecord])
      .select("*")
      .single()

    if (error) {
      throw new Error(`Failed to insert file record: ${error.message}`)
    }

    if (!createdFile) {
      throw new Error("File record was not created successfully.")
    }

    await createFileWorkspace({
      user_id: createdFile.user_id,
      file_id: createdFile.id,
      workspace_id
    })

    const filePath = await uploadFile(file, {
      name: createdFile.name,
      user_id: createdFile.user_id,
      file_id: createdFile.id // Use createdFile.id for consistency in storage naming
    })

    await updateFile(createdFile.id, {
      file_path: filePath
    })

    // Send the extracted text, fileId, embeddingsProvider, and fileExtension
    const response = await fetch(`/api/retrieval/process/pptx`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        text: text, // <--- Send the extracted text (like for DOCX)
        fileId: createdFile.id,
        embeddingsProvider,
        fileExtension: "pptx" // Explicitly define fileExtension
      })
    })

    if (!response.ok) {
      const jsonText = await response.text()
      let errorMessage = "Unknown error"
      try {
        const json = JSON.parse(jsonText)
        errorMessage = json.message || errorMessage
      } catch (parseError) {
        console.error(
          "Failed to parse error response from /api/retrieval/process/pptx:",
          parseError
        )
      }
      console.error(
        `Error processing file:${createdFile.id}, status:${response.status}, response:${errorMessage}`
      )
      toast.error(`Failed to process file. Reason: ${errorMessage}`, {
        duration: 10000
      })
      await deleteFile(createdFile.id) // Clean up partially created file
      throw new Error(`Failed to process file on server: ${errorMessage}`)
    }

    const fetchedFile = await getFileById(createdFile.id)

    return fetchedFile
  } catch (error) {
    console.error("Error creating presentation file:", error)
    toast.error("Failed to create presentation file due to an internal error.")
    throw error
  }
}

// New function for PPT (server-side binary processing)
export const createPptFile = async (
  file: File,
  fileRecord: TablesInsert<"files">,
  workspace_id: string,
  embeddingsProvider: "openai" | "local"
) => {
  try {
    let validFilename = fileRecord.name
      .replace(/[^a-z0-9.]/gi, "_")
      .toLowerCase()
    const extension = file.name.split(".").pop()
    const extensionIndex = validFilename.lastIndexOf(".")
    const baseName = validFilename.substring(
      0,
      extensionIndex < 0 ? undefined : extensionIndex
    )
    const maxBaseNameLength = 100 - (extension?.length || 0) - 1
    fileRecord.name =
      baseName.length > maxBaseNameLength
        ? baseName.substring(0, maxBaseNameLength) + "." + extension
        : baseName + "." + extension

    const { data: createdFile, error } = await supabase
      .from("files")
      .insert([fileRecord])
      .select("*")
      .single()

    if (error) {
      throw new Error(`Failed to insert file record: ${error.message}`)
    }

    if (!createdFile) {
      throw new Error("File record was not created successfully.")
    }

    await createFileWorkspace({
      user_id: createdFile.user_id,
      file_id: createdFile.id,
      workspace_id
    })

    const filePath = await uploadFile(file, {
      name: createdFile.name,
      user_id: createdFile.user_id,
      file_id: createdFile.id
    })

    await updateFile(createdFile.id, {
      file_path: filePath
    })

    // Send to PPT specific processing endpoint (server will download and extract)
    const response = await fetch(`/api/retrieval/process/ppt`, {
      // New path
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        fileId: createdFile.id, // Only send fileId, server handles binary
        embeddingsProvider
      })
    })

    if (!response.ok) {
      const jsonText = await response.text()
      let errorMessage = "Unknown error"
      try {
        const json = JSON.parse(jsonText)
        errorMessage = json.message || errorMessage
      } catch (parseError) {
        console.error(
          "Failed to parse error response from /api/retrieval/process/ppt:",
          parseError
        )
      }
      console.error(
        `Error processing file:${createdFile.id}, status:${response.status}, response:${errorMessage}`
      )
      toast.error(`Failed to process file. Reason: ${errorMessage}`, {
        duration: 10000
      })
      await deleteFile(createdFile.id)
      throw new Error(`Failed to process file on server: ${errorMessage}`)
    }

    const fetchedFile = await getFileById(createdFile.id)

    return fetchedFile
  } catch (error) {
    console.error("Error creating PPT file:", error)
    toast.error("Failed to create PPT file due to an internal error.")
    throw error
  }
}

// Handle Excel files (xlsx and xls)
export const createExcelFile = async (
  text: string, // Extracted text (CSV)
  file: File,
  fileRecord: TablesInsert<"files">,
  workspace_id: string,
  embeddingsProvider: "openai" | "local"
) => {
  try {
    let validFilename = fileRecord.name
      .replace(/[^a-z0-9.]/gi, "_")
      .toLowerCase()
    const extension = file.name.split(".").pop()?.toLowerCase()
    if (extension !== "xlsx" && extension !== "xls") {
      throw new Error("Only .xlsx and .xls files are supported.")
    }
    const extensionIndex = validFilename.lastIndexOf(".")
    const baseName = validFilename.substring(
      0,
      extensionIndex < 0 ? undefined : extensionIndex
    )
    const maxBaseNameLength = 100 - (extension?.length || 0) - 1
    fileRecord.name =
      baseName.length > maxBaseNameLength
        ? baseName.substring(0, maxBaseNameLength) + "." + extension
        : baseName + "." + extension

    const { data: createdFile, error } = await supabase
      .from("files")
      .insert([fileRecord])
      .select("*")
      .single()

    if (error) {
      throw new Error(`Failed to insert file record: ${error.message}`)
    }

    if (!createdFile) {
      throw new Error("File record was not created successfully.")
    }

    await createFileWorkspace({
      user_id: createdFile.user_id,
      file_id: createdFile.id,
      workspace_id
    })

    const filePath = await uploadFile(file, {
      name: createdFile.name,
      user_id: createdFile.user_id,
      file_id: createdFile.id
    })

    await updateFile(createdFile.id, {
      file_path: filePath
    })

    // Use a single endpoint for both xlsx and xls, pass the extension
    const response = await fetch(`/api/retrieval/process/xlsx`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        text: text, // Send the extracted CSV text here
        fileId: createdFile.id,
        embeddingsProvider,
        fileExtension: extension
      })
    })

    if (!response.ok) {
      const jsonText = await response.text()
      let errorMessage = "Unknown error"
      try {
        const json = JSON.parse(jsonText)
        errorMessage = json.message || errorMessage
      } catch (parseError) {
        console.error(
          `Failed to parse error response from /api/retrieval/process/xlsx:`,
          parseError
        )
      }
      console.error(
        `Error processing file:${createdFile.id}, status:${response.status}, response:${errorMessage}`
      )
      toast.error(`Failed to process file. Reason: ${errorMessage}`, {
        duration: 10000
      })
      await deleteFile(createdFile.id)
      throw new Error(`Failed to process file on server: ${errorMessage}`)
    }

    const fetchedFile = await getFileById(createdFile.id)

    return fetchedFile
  } catch (error) {
    console.error("Error creating Excel file:", error)
    toast.error("Failed to create Excel file due to an internal error.")
    throw error
  }
}

export const createFiles = async (
  files: TablesInsert<"files">[],
  workspace_id: string
) => {
  const { data: createdFiles, error } = await supabase
    .from("files")
    .insert(files)
    .select("*")

  if (error) {
    throw new Error(error.message)
  }

  await createFileWorkspaces(
    createdFiles.map(file => ({
      user_id: file.user_id,
      file_id: file.id,
      workspace_id
    }))
  )

  return createdFiles
}

export const createFileWorkspace = async (item: {
  user_id: string
  file_id: string
  workspace_id: string
}) => {
  const { data: createdFileWorkspace, error } = await supabase
    .from("file_workspaces")
    .insert([item])
    .select("*")
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return createdFileWorkspace
}

export const createFileWorkspaces = async (
  items: { user_id: string; file_id: string; workspace_id: string }[]
) => {
  const { data: createdFileWorkspaces, error } = await supabase
    .from("file_workspaces")
    .insert(items)
    .select("*")

  if (error) throw new Error(error.message)

  return createdFileWorkspaces
}

export const updateFile = async (
  fileId: string,
  file: TablesUpdate<"files">
) => {
  const { data: updatedFile, error } = await supabase
    .from("files")
    .update(file)
    .eq("id", fileId)
    .select("*")
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return updatedFile
}

export const deleteFile = async (fileId: string) => {
  const { error } = await supabase.from("files").delete().eq("id", fileId)

  if (error) {
    throw new Error(error.message)
  }

  return true
}

export const deleteFileWorkspace = async (
  fileId: string,
  workspaceId: string
) => {
  const { error } = await supabase
    .from("file_workspaces")
    .delete()
    .eq("file_id", fileId)
    .eq("workspace_id", workspaceId)

  if (error) throw new Error(error.message)

  return true
}
