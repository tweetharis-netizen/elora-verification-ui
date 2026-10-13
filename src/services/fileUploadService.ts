import type { CopilotFileAttachment } from '../lib/llm/types';
import { API_BASE, getAuthHeaders } from './dataService';

export interface UploadResponse {
  success: boolean;
  file?: CopilotFileAttachment;
  error?: string;
}

export const uploadCopilotFile = async (file: File): Promise<UploadResponse> => {
  try {
    const formData = new FormData();
    formData.append('file', file);

    const headers = getAuthHeaders();
    delete headers['Content-Type'];
    const response = await fetch(`${API_BASE}/files/upload`, {
      method: 'POST',
      body: formData,
      headers,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return {
        success: false,
        error: errorData.message || errorData.error || `Upload failed with status ${response.status}`,
      };
    }

    const data = await response.json();
    return {
      success: true,
      file: data as CopilotFileAttachment,
    };
  } catch (error) {
    console.error('File upload error:', error);
    return {
      success: false,
      error: 'An unexpected error occurred during upload',
    };
  }
};
