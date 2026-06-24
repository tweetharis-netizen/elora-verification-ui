import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const navigate = useNavigate();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword && email) {
      localStorage.setItem(`elora_pitch_pass_${email}`, newPassword);
      localStorage.setItem('elora_auth_bypass', 'true');
    }
    navigate('/login');
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#2D213F]">
      <div className="bg-white p-8 rounded-xl shadow-2xl max-w-md w-full">
        <h2 className="text-2xl font-bold mb-6 text-center text-gray-800">Elora Prototype Reset</h2>
        
        {step === 'email' ? (
          <form onSubmit={(e) => { e.preventDefault(); setStep('password'); }}>
            <label className="block text-sm font-medium mb-2 text-gray-700">Enter Test Email</label>
            <input 
              type="email" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              className="w-full p-3 border border-gray-300 rounded-lg mb-4 text-black"
              required 
            />
            <button type="submit" className="w-full bg-[#2D213F] text-white p-3 rounded-lg font-semibold hover:bg-[#3d2d55] transition-colors">
              Next
            </button>
          </form>
        ) : (
          <form onSubmit={handleSave}>
            <label className="block text-sm font-medium mb-2 text-gray-700">Enter New Test Password</label>
            <input 
              type="password" 
              value={newPassword} 
              onChange={(e) => setNewPassword(e.target.value)} 
              className="w-full p-3 border border-gray-300 rounded-lg mb-4 text-black"
              required 
            />
            <button type="submit" className="w-full bg-[#2D213F] text-white p-3 rounded-lg font-semibold hover:bg-[#3d2d55] transition-colors">
              Save & Login
            </button>
          </form>
        )}
      </div>
    </div>
  );
}