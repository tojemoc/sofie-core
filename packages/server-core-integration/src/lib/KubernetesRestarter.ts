import * as fs from 'node:fs/promises'
import type { SomeLogger } from './types.js'

export class KubernetesRestarter {
	private static namespaceCache: string | null = null
	static async getNamespace(): Promise<string> {
		KubernetesRestarter.namespaceCache ??= (
			await fs.readFile('/var/run/secrets/kubernetes.io/serviceaccount/namespace', 'utf8')
		).trim()
		if (!KubernetesRestarter.namespaceCache)
			throw new Error('Kubernetes namespace secret could not be read from file')

		return KubernetesRestarter.namespaceCache
	}
	static readonly k8sConfig = {
		runs_on_k8s: `${process.env.RUNS_ON_K8S}`.toLowerCase() === 'true',
	}
	static canUseK8sRestarter(): boolean {
		return KubernetesRestarter.k8sConfig.runs_on_k8s
	}
	private readonly deploymentName: string
	constructor(
		private readonly logger: SomeLogger,
		defaultDeploymentName: string
	) {
		this.deploymentName = process.env.DEPLOYMENT_NAME || defaultDeploymentName
		if (!this.deploymentName) throw new Error('Deployment name is empty string, cannot restart')
	}
	async restartKube(): Promise<boolean> {
		this.logger.info(`Attempting to restart Kubernetes deployment: ${this.deploymentName}`)
		try {
			const { AppsV1Api, KubeConfig, PatchStrategy, setHeaderOptions } = await import('@kubernetes/client-node')
			const kc = new KubeConfig()
			kc.loadFromDefault()
			const k8sApi = kc.makeApiClient(AppsV1Api)

			const patch = {
				spec: {
					template: {
						metadata: {
							annotations: {
								'kubectl.kubernetes.io/restartedAt': new Date().toISOString(),
							},
						},
					},
				},
			}
			const namespace = await KubernetesRestarter.getNamespace()

			const res = await k8sApi.patchNamespacedDeploymentWithHttpInfo(
				{
					name: this.deploymentName,
					namespace,
					body: patch,
				},
				setHeaderOptions('Content-Type', PatchStrategy.StrategicMergePatch)
			)
			this.logger.info(`Successfully restarted deployment ${this.deploymentName}`)
			return res.httpStatusCode >= 200 && res.httpStatusCode < 300
		} catch (err: any) {
			this.logger.error(`Full error: ${JSON.stringify(err, null, 2)}`)
			throw err
		}
	}
}
