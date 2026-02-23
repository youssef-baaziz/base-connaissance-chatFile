export const suggestFileSplitting = (
  totalTokens: number,
  maxTokens: number
) => {
  const parts = Math.ceil(totalTokens / maxTokens)
  return {
    suggestedParts: parts,
    tokensPerPart: Math.ceil(totalTokens / parts),
    message: `Split your file into approximately ${parts} parts of ${Math.ceil(totalTokens / parts).toLocaleString()} tokens each.`
  }
}
