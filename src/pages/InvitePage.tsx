import React, { useEffect, useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'

interface InvitationData {
  id: string
  provider: string
  userDetails: string
  roles: string
  domain: string
  status: 'pending' | 'accepted' | 'expired'
  generatedAt: string
  numHoursToExpiration: number
  invitationUrlB64Url?: string
}

export function InvitePage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [invitation, setInvitation] = useState<InvitationData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [armUrl, setArmUrl] = useState<string | null>(null)

  useEffect(() => {
    const inviteParam = searchParams.get('i')
    
    if (!inviteParam) {
      setError('Invalid invitation link. Please check the URL or request a new invitation.')
      setLoading(false)
      return
    }

    // Decode the base64url invitation URL
    try {
      const decodedUrl = atob(inviteParam.replace(/-/g, '+').replace(/_/g, '/'))
      setArmUrl(decodedUrl)
      
      // For now, we'll just show the invitation interface
      // In a full implementation, you might validate the invitation against the database
      setInvitation({
        id: 'demo-invite',
        provider: 'aad',
        userDetails: 'user@example.com',
        roles: 'administrator',
        domain: 'cashflow.brugadin.com',
        status: 'pending',
        generatedAt: new Date().toISOString(),
        numHoursToExpiration: 168,
        invitationUrlB64Url: inviteParam
      })
    } catch (decodeError) {
      setError('Invalid invitation format. Please check the URL or request a new invitation.')
    }
    
    setLoading(false)
  }, [searchParams])

  const handleAcceptInvite = () => {
    if (armUrl) {
      // Redirect to Azure ARM invitation URL
      window.location.href = armUrl
    }
  }

  const handleGoToApp = () => {
    navigate('/')
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white shadow-lg rounded-lg p-8 max-w-md w-full text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading invitation...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white shadow-lg rounded-lg p-8 max-w-md w-full text-center">
          <div className="w-12 h-12 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
            <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-4">Invalid Invitation</h1>
          <p className="text-gray-600 mb-6">{error}</p>
          <div className="space-y-3">
            <button
              onClick={handleGoToApp}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              Go to Application
            </button>
            <p className="text-sm text-gray-500">
              Need help? Contact your administrator for a new invitation.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (invitation?.status === 'expired') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white shadow-lg rounded-lg p-8 max-w-md w-full text-center">
          <div className="w-12 h-12 mx-auto mb-4 bg-yellow-100 rounded-full flex items-center justify-center">
            <svg className="w-6 h-6 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-4">Invitation Expired</h1>
          <p className="text-gray-600 mb-2">This invitation has expired and can no longer be used.</p>
          <p className="text-sm text-gray-500 mb-6">
            Expired on: {new Date(new Date(invitation.generatedAt).getTime() + invitation.numHoursToExpiration * 60 * 60 * 1000).toLocaleDateString()}
          </p>
          <div className="space-y-3">
            <button
              onClick={handleGoToApp}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              Go to Application
            </button>
            <p className="text-sm text-gray-500">
              Contact your administrator for a new invitation.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (invitation?.status === 'accepted') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white shadow-lg rounded-lg p-8 max-w-md w-full text-center">
          <div className="w-12 h-12 mx-auto mb-4 bg-green-100 rounded-full flex items-center justify-center">
            <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-4">Already Accepted</h1>
          <p className="text-gray-600 mb-6">This invitation has already been accepted. You can now access the application.</p>
          <button
            onClick={handleGoToApp}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            Go to Application
          </button>
        </div>
      </div>
    )
  }

  // Active invitation - show accept interface
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white shadow-lg rounded-lg p-8 max-w-md w-full">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 mx-auto mb-4 bg-blue-100 rounded-full flex items-center justify-center">
            <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-2">You're Invited!</h1>
          <p className="text-gray-600">You've been invited to join Cashflow Planner</p>
        </div>

        {/* Invitation Details */}
        <div className="bg-gray-50 rounded-lg p-4 mb-6">
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-sm font-medium text-gray-500">User:</span>
              <span className="text-sm text-gray-900">{invitation?.userDetails}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm font-medium text-gray-500">Role:</span>
              <span className="text-sm text-gray-900 capitalize">{invitation?.roles}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm font-medium text-gray-500">Provider:</span>
              <span className="text-sm text-gray-900 uppercase">{invitation?.provider === 'aad' ? 'Azure AD' : invitation?.provider}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm font-medium text-gray-500">Domain:</span>
              <span className="text-sm text-gray-900">{invitation?.domain}</span>
            </div>
          </div>
        </div>

        {/* Sign-in Notice */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-blue-800">Sign-in Required</h3>
              <p className="mt-1 text-sm text-blue-700">
                You'll be redirected to sign in with your {invitation?.provider === 'aad' ? 'Azure AD' : invitation?.provider} account to complete the invitation.
              </p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-3">
          <button
            onClick={handleAcceptInvite}
            disabled={!armUrl}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white font-medium py-2 px-4 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            Accept Invitation
          </button>
          
          <button
            onClick={handleGoToApp}
            className="w-full bg-white hover:bg-gray-50 text-gray-700 font-medium py-2 px-4 border border-gray-300 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            Cancel
          </button>
        </div>

        {/* Footer */}
        <div className="mt-6 pt-6 border-t border-gray-200 text-center">
          <p className="text-xs text-gray-500">
            This invitation expires on{' '}
            {new Date(new Date(invitation?.generatedAt || '').getTime() + (invitation?.numHoursToExpiration || 0) * 60 * 60 * 1000).toLocaleDateString()}
          </p>
        </div>
      </div>
    </div>
  )
}
