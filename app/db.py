import os,mysql.connector
def connect():
 return mysql.connector.connect(host=os.getenv('MYSQL_HOST','127.0.0.1'),port=int(os.getenv('MYSQL_PORT','3306')),user=os.getenv('MYSQL_USER','root'),password=os.getenv('MYSQL_PASSWORD',''),database=os.getenv('MYSQL_DATABASE','mikrowatch'))
def ok():
 try:
  c=connect(); c.close(); return True
 except Exception:return False
def all(sql,p=()):
 c=connect(); cur=c.cursor(dictionary=True)
 try: cur.execute(sql,p); return cur.fetchall()
 finally: cur.close(); c.close()
def one(sql,p=()):
 r=all(sql,p); return r[0] if r else None
def exec(sql,p=()):
 c=connect(); cur=c.cursor()
 try: cur.execute(sql,p); c.commit(); return cur.lastrowid
 finally: cur.close(); c.close()
