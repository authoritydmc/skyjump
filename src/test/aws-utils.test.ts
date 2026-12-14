import test from "node:test";
import assert from "node:assert";
import http from "node:http";
import { signRequest } from "../utils/aws.js";
import { parseXml, childText, findPath } from "../utils/xml.js";
import { listEC2Instances, listRDSDatabases, listCacheClusters, findSSMBastionInstance } from "../services/aws-discovery.js";

test("signRequest matches the AWS SigV4 documented example", () => {
  const headers = signRequest({
    method: "GET",
    url: new URL("https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08"),
    region: "us-east-1",
    service: "iam",
    credentials: { accessKeyId: "AKIDEXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" },
    headers: { "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
    body: "",
    now: new Date("2015-08-30T12:36:00Z"),
    includeContentSha256: false,
  });
  assert.ok(headers.authorization.endsWith("Signature=33f5dad2191de0cb4b7ab912f876876c2c4f72e2991a458f9499233c7b992438"), headers.authorization);
});

test("parseXml handles namespaces, entities, and CDATA", () => {
  const doc = parseXml(`<?xml version="1.0"?><root xmlns="http://x"><a>1 &amp; 2</a><b><![CDATA[raw <text>]]></b><c/></root>`);
  assert.strictEqual(childText(findPath(doc, "root"), "a"), "1 & 2");
  assert.strictEqual(childText(findPath(doc, "root"), "b"), "raw <text>");
});

const EC2_XML = `<?xml version="1.0" encoding="UTF-8"?>
<DescribeInstancesResponse xmlns="http://ec2.amazonaws.com/doc/2016-11-15/"><requestId>req-1</requestId><reservationSet><item><reservationId>r-1</reservationId><instancesSet>
<item><instanceId>i-bastion</instanceId><instanceType>t3.micro</instanceType><platformDetails>Linux/UNIX</platformDetails><vpcId>vpc-1</vpcId><subnetId>sub-1</subnetId><privateIpAddress>10.0.0.5</privateIpAddress><publicIpAddress>54.0.0.5</publicIpAddress><launchTime>2026-01-01T00:00:00.000Z</launchTime><instanceState><code>16</code><name>running</name></instanceState><tagSet><item><key>Name</key><value>jump-bastion</value></item></tagSet></item>
<item><instanceId>i-db</instanceId><instanceType>t3.small</instanceType><vpcId>vpc-1</vpcId><privateIpAddress>10.0.0.6</privateIpAddress><launchTime>2026-01-02T00:00:00.000Z</launchTime><instanceState><code>80</code><name>stopped</name></instanceState><tagSet><item><key>Name</key><value>db-box</value></item></tagSet></item>
</instancesSet></item></reservationSet></DescribeInstancesResponse>`;

const RDS_INSTANCES_XML = `<?xml version="1.0"?><DescribeDBInstancesResponse xmlns="http://rds.amazonaws.com/doc/2014-10-31/"><DescribeDBInstancesResult><DBInstances><DBInstance><DBInstanceIdentifier>orders-db</DBInstanceIdentifier><Engine>postgres</Engine><EngineVersion>16.1</EngineVersion><DBInstanceStatus>available</DBInstanceStatus><MasterUsername>admin</MasterUsername><DBName>orders</DBName><Endpoint><Address>orders.example.com</Address><Port>5432</Port></Endpoint><DBSubnetGroup><VpcId>vpc-1</VpcId></DBSubnetGroup></DBInstance></DBInstances></DescribeDBInstancesResult></DescribeDBInstancesResponse>`;

const RDS_CLUSTERS_XML = `<?xml version="1.0"?><DescribeDBClustersResponse xmlns="http://rds.amazonaws.com/doc/2014-10-31/"><DescribeDBClustersResult><DBClusters><DBCluster><DBClusterIdentifier>aurora-main</DBClusterIdentifier><Engine>aurora-postgresql</Engine><EngineVersion>16.1</EngineVersion><Status>available</Status><MasterUsername>admin</MasterUsername><DatabaseName>app</DatabaseName><Endpoint>aurora.example.com</Endpoint><Port>5432</Port><DBSubnetGroup>vpc-1</DBSubnetGroup></DBCluster></DBClusters></DescribeDBClustersResult></DescribeDBClustersResponse>`;

const ELASTICACHE_XML = `<?xml version="1.0"?><DescribeCacheClustersResponse xmlns="http://elasticache.amazonaws.com/doc/2015-02-02/"><DescribeCacheClustersResult><CacheClusters><CacheCluster><CacheClusterId>cache-1</CacheClusterId><Engine>redis</Engine><CacheClusterStatus>available</CacheClusterStatus><ConfigurationEndpoint><Address>cache.example.com</Address><Port>6379</Port></ConfigurationEndpoint></CacheCluster></CacheClusters></DescribeCacheClustersResult></DescribeCacheClustersResponse>`;

test("discovery parses Query XML from a stub endpoint", async () => {
  const actions: string[] = [];
  const server = http.createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      const params = new URLSearchParams(data);
      const action = params.get("Action") || "";
      actions.push(action);
      assert.ok(String(req.headers.authorization || "").startsWith("AWS4-HMAC-SHA256"), "request must be SigV4 signed");
      res.writeHead(200, { "content-type": "text/xml" });
      if (action === "DescribeInstances") res.end(EC2_XML);
      else if (action === "DescribeDBInstances") res.end(RDS_INSTANCES_XML);
      else if (action === "DescribeDBClusters") res.end(RDS_CLUSTERS_XML);
      else if (action === "DescribeCacheClusters") res.end(ELASTICACHE_XML);
      else { res.writeHead(400); res.end("<?xml version=\"1.0\"?><ErrorResponse><Error><Code>BadAction</Code><Message>unknown</Message></Error></ErrorResponse>"); }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as any).port;
  const prev = {
    id: process.env.AWS_ACCESS_KEY_ID, key: process.env.AWS_SECRET_ACCESS_KEY,
    ep: process.env.AWS_ENDPOINT_URL, region: process.env.AWS_REGION,
  };
  process.env.AWS_ACCESS_KEY_ID = "AKIDEXAMPLE";
  process.env.AWS_SECRET_ACCESS_KEY = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
  process.env.AWS_ENDPOINT_URL = `http://127.0.0.1:${port}`;
  delete process.env.AWS_REGION;
  try {
    const instances = await listEC2Instances({ region: "us-east-1" });
    assert.strictEqual(instances.length, 2);
    assert.strictEqual(instances[0].name, "jump-bastion");
    assert.strictEqual(instances[0].state, "running");
    assert.strictEqual(instances[0].privateIp, "10.0.0.5");
    assert.strictEqual(instances[0].tags.Name, "jump-bastion");

    assert.strictEqual(await findSSMBastionInstance("vpc-1", { region: "us-east-1" }), "i-bastion");

    const dbs = await listRDSDatabases({ region: "us-east-1" });
    assert.strictEqual(dbs.length, 2);
    assert.strictEqual(dbs[0].dbIdentifier, "orders-db");
    assert.strictEqual(dbs[0].endpoint, "orders.example.com");
    assert.strictEqual(dbs[0].vpcId, "vpc-1");
    assert.ok(dbs[1].dbIdentifier.includes("Aurora"));

    const caches = await listCacheClusters({ region: "us-east-1" });
    assert.strictEqual(caches.length, 1);
    assert.strictEqual(caches[0].endpoint, "cache.example.com");
    assert.strictEqual(caches[0].port, 6379);

    assert.ok(actions.includes("DescribeInstances"));
    assert.ok(actions.includes("DescribeDBClusters"));
  } finally {
    const restore = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
    restore("AWS_ACCESS_KEY_ID", prev.id); restore("AWS_SECRET_ACCESS_KEY", prev.key);
    restore("AWS_ENDPOINT_URL", prev.ep); restore("AWS_REGION", prev.region);
    server.close();
  }
});
