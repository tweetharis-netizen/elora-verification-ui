import toast from 'react-hot-toast';

export const useToast = () => {
    const showToast = (message: string) => {
        toast(message, {
            className: 'bg-slate-900 border border-slate-700 text-slate-100 rounded-none shadow-none px-4 py-3 font-medium text-sm',
            style: {
                background: '#0f172a',
                color: '#f1f5f9',
                border: '1px solid #334155',
                borderRadius: '0px',
                boxShadow: 'none',
            }
        });
    };

    return { showToast };
};
