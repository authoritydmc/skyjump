import { awsQueryRequest } from "../utils/aws.js";
import { child, children, childText, type XmlNode } from "../utils/xml.js";
import { EC2InstanceInfo, RDSDatabaseInfo, CacheClusterInfo } from "../types.js";

export interface AWSOptions {
  region?: string;
  profile?: string;
}

function resultNode(doc: XmlNode): XmlNode {
  const root = doc.children[0];
  return root?.children.find((c) => c.tag.endsWith("Result")) || root || doc;
}

/**
 * Lists active and stopped EC2 instances in the current AWS region.
 */
export async function listEC2Instances(options: AWSOptions = {}): Promise<EC2InstanceInfo[]> {
  const doc = await awsQueryRequest({
    service: "ec2",
    region: options.region,
    profile: options.profile,
    action: "DescribeInstances",
    version: "2016-11-15",
  });
  const result = resultNode(doc);

  const instances: EC2InstanceInfo[] = [];

  for (const reservation of children(result, "reservationSet")) {
    for (const reservationItem of children(reservation, "item")) {
      for (const inst of children(reservationItem, "instancesSet")) {
        for (const item of children(inst, "item")) {
          const tags: Record<string, string> = {};
          let name = childText(item, "instanceId") || "Unnamed";

          for (const t of children(child(item, "tagSet"), "item")) {
            const k = childText(t, "key");
            const v = childText(t, "value");
            if (k && v) {
              tags[k] = v;
              if (k.toLowerCase() === "name") {
                name = v;
              }
            }
          }

          const launchTime = childText(item, "launchTime");
          instances.push({
            instanceId: childText(item, "instanceId") || "",
            name,
            state: childText(child(item, "instanceState"), "name") || "unknown",
            privateIp: childText(item, "privateIpAddress"),
            publicIp: childText(item, "publicIpAddress"),
            vpcId: childText(item, "vpcId"),
            subnetId: childText(item, "subnetId"),
            platform: childText(item, "platformDetails") || childText(item, "platform") || "Linux/UNIX",
            instanceType: childText(item, "instanceType"),
            launchTime: launchTime ? new Date(launchTime) : undefined,
            tags,
          });
        }
      }
    }
  }

  return instances;
}

/**
 * Lists RDS Database instances and Aurora clusters.
 */
export async function listRDSDatabases(options: AWSOptions = {}): Promise<RDSDatabaseInfo[]> {
  const databases: RDSDatabaseInfo[] = [];

  try {
    const doc = await awsQueryRequest({
      service: "rds",
      region: options.region,
      profile: options.profile,
      action: "DescribeDBInstances",
      version: "2014-10-31",
    });
    const result = resultNode(doc);
    for (const db of children(child(result, "DBInstances"), "DBInstance")) {
      const address = childText(child(db, "Endpoint"), "Address");
      if (address) {
        const engine = childText(db, "Engine") || "unknown";
        const portText = childText(child(db, "Endpoint"), "Port");
        databases.push({
          dbIdentifier: childText(db, "DBInstanceIdentifier") || "",
          engine,
          engineVersion: childText(db, "EngineVersion"),
          endpoint: address,
          port: portText ? parseInt(portText, 10) : (engine.includes("mysql") ? 3306 : 5432),
          status: childText(db, "DBInstanceStatus") || "unknown",
          vpcId: childText(child(db, "DBSubnetGroup"), "VpcId"),
          masterUsername: childText(db, "MasterUsername"),
          dbName: childText(db, "DBName"),
        });
      }
    }
  } catch (err) {
    // Continue to check clusters if permissions allow
  }

  try {
    const doc = await awsQueryRequest({
      service: "rds",
      region: options.region,
      profile: options.profile,
      action: "DescribeDBClusters",
      version: "2014-10-31",
    });
    const result = resultNode(doc);
    for (const cluster of children(child(result, "DBClusters"), "DBCluster")) {
      const endpoint = childText(cluster, "Endpoint");
      if (endpoint) {
        const portText = childText(cluster, "Port");
        databases.push({
          dbIdentifier: `${childText(cluster, "DBClusterIdentifier") || ""} (Aurora Cluster)`,
          engine: childText(cluster, "Engine") || "aurora",
          engineVersion: childText(cluster, "EngineVersion"),
          endpoint,
          port: portText ? parseInt(portText, 10) : 5432,
          status: childText(cluster, "Status") || "unknown",
          vpcId: childText(cluster, "DBSubnetGroup"),
          masterUsername: childText(cluster, "MasterUsername"),
          dbName: childText(cluster, "DatabaseName"),
        });
      }
    }
  } catch (err) {}

  return databases;
}

/**
 * Lists ElastiCache Redis & Memcached clusters.
 */
export async function listCacheClusters(options: AWSOptions = {}): Promise<CacheClusterInfo[]> {
  const doc = await awsQueryRequest({
    service: "elasticache",
    region: options.region,
    profile: options.profile,
    action: "DescribeCacheClusters",
    version: "2015-02-02",
    queryParams: { ShowCacheNodeInfo: "true" },
  });
  const result = resultNode(doc);
  const clusters: CacheClusterInfo[] = [];

  for (const c of children(child(result, "CacheClusters"), "CacheCluster")) {
    const confEndpoint = child(c, "ConfigurationEndpoint");
    const firstNode = children(child(c, "CacheNodes"), "CacheNode")[0];
    const nodeEndpoint = child(firstNode, "Endpoint");
    const endpoint = childText(confEndpoint, "Address") || childText(nodeEndpoint, "Address") || "";
    const portText = childText(confEndpoint, "Port") || childText(nodeEndpoint, "Port");
    const port = portText ? parseInt(portText, 10) : 6379;

    if (endpoint) {
      clusters.push({
        clusterId: childText(c, "CacheClusterId") || "",
        engine: childText(c, "Engine") || "redis",
        endpoint,
        port,
        status: childText(c, "CacheClusterStatus") || "unknown",
      });
    }
  }

  return clusters;
}

/**
 * Finds an online running EC2 instance inside a target VPC that can act as an SSM Jump Bastion.
 */
export async function findSSMBastionInstance(vpcId?: string, options: AWSOptions = {}): Promise<string | null> {
  const instances = await listEC2Instances(options);
  const running = instances.filter((i) => i.state === "running");

  if (vpcId) {
    // Find bastion or running instance in that VPC
    const inVpc = running.filter((i) => i.vpcId === vpcId);
    // Prefer instance with 'bastion' or 'jump' or 'ssm' in name
    const bastion = inVpc.find((i) => /bastion|jump|nat|gateway/i.test(i.name)) || inVpc[0];
    if (bastion) return bastion.instanceId;
  }

  // Fallback to any running bastion or running instance
  const bastion = running.find((i) => /bastion|jump|nat|gateway/i.test(i.name)) || running[0];
  return bastion ? bastion.instanceId : null;
}
