import { Request, Response } from 'express';
import { db, PrismDocument } from '../db.js';

export const createDocument = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user?.id || 'student_1';
        const { title, content, assignmentId } = req.body;
        
        const newDocument: PrismDocument = {
            id: `doc_${Date.now()}_${Math.random().toString(36).substring(7)}`,
            studentId: userId,
            title: title || 'Untitled Document',
            content: content || '',
            assignmentId,
            lastSaved: new Date().toISOString()
        };

        db.prismDocuments.push(newDocument);
        res.status(201).json(newDocument);
    } catch (error) {
        console.error('Error creating document:', error);
        res.status(500).json({ error: 'Failed to create document' });
    }
};

export const getUserDocuments = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user?.id || 'student_1';
        // db.prismDocuments holds all in-memory documents; filter by owner.
        const userDocs = db.prismDocuments.filter(d => d.studentId === userId);
        
        res.status(200).json(userDocs);
    } catch (error) {
        console.error('Error fetching documents:', error);
        res.status(500).json({ error: 'Failed to fetch documents' });
    }
};

export const getDocument = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const userId = (req as any).user?.id || 'student_1';
        
        const doc = db.prismDocuments.find(d => d.id === id && d.studentId === userId);
        
        if (!doc) {
            return res.status(404).json({ error: 'Document not found' });
        }
        
        res.status(200).json(doc);
    } catch (error) {
        console.error('Error fetching document:', error);
        res.status(500).json({ error: 'Failed to fetch document' });
    }
};

export const updateDocument = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const userId = (req as any).user?.id || 'student_1';
        const { title, content } = req.body;
        
        const docIndex = db.prismDocuments.findIndex(d => d.id === id && d.studentId === userId);
        
        if (docIndex === -1) {
            return res.status(404).json({ error: 'Document not found' });
        }
        
        const updatedDoc = {
            ...db.prismDocuments[docIndex],
            title: title !== undefined ? title : db.prismDocuments[docIndex].title,
            content: content !== undefined ? content : db.prismDocuments[docIndex].content,
            lastSaved: new Date().toISOString()
        };
        
        db.prismDocuments[docIndex] = updatedDoc;
        
        res.status(200).json(updatedDoc);
    } catch (error) {
        console.error('Error updating document:', error);
        res.status(500).json({ error: 'Failed to update document' });
    }
};
