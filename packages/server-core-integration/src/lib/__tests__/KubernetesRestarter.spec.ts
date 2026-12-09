const mockPatchNamespacedDeploymentWithHttpInfo = jest.fn()
const mockMakeApiClient = jest.fn(() => ({
	patchNamespacedDeploymentWithHttpInfo: mockPatchNamespacedDeploymentWithHttpInfo,
}))
const mockSetHeaderOptions = jest.fn()

jest.mock('@kubernetes/client-node', () => ({
	AppsV1Api: class AppsV1Api {},
	KubeConfig: class KubeConfig {
		loadFromDefault = jest.fn()
		makeApiClient = mockMakeApiClient
	},
	PatchStrategy: {
		StrategicMergePatch: 'application/strategic-merge-patch+json',
	},
	setHeaderOptions: mockSetHeaderOptions,
}))

jest.mock('node:fs/promises', () => ({
	readFile: jest.fn().mockResolvedValue('test-namespace\n'),
}))

import { KubernetesRestarter } from '../KubernetesRestarter.js'

describe('KubernetesRestarter', () => {
	beforeEach(() => {
		mockPatchNamespacedDeploymentWithHttpInfo.mockReset().mockResolvedValue({ httpStatusCode: 200 })
		mockMakeApiClient.mockClear()
		mockSetHeaderOptions.mockReset().mockReturnValue({})
	})

	test('restarts its deployment using a strategic merge patch', async () => {
		const logger = {
			info: jest.fn(),
			error: jest.fn(),
		}
		const restarter = new KubernetesRestarter(logger as any, 'test-deployment')

		await expect(restarter.restartKube()).resolves.toBe(true)

		expect(mockMakeApiClient).toHaveBeenCalledTimes(1)
		expect(mockSetHeaderOptions).toHaveBeenCalledWith(
			'Content-Type',
			'application/strategic-merge-patch+json'
		)
		expect(mockPatchNamespacedDeploymentWithHttpInfo).toHaveBeenCalledWith(
			{
				name: 'test-deployment',
				namespace: 'test-namespace',
				body: {
					spec: {
						template: {
							metadata: {
								annotations: {
									'kubectl.kubernetes.io/restartedAt': expect.any(String),
								},
							},
						},
					},
				},
			},
			{}
		)
	})
})
